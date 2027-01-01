import { describe, expect, it } from 'vitest';
import { ingestBatch } from '../../src/ingestion/pipeline.js';
import { createRepositories, now, pageViewEvent, secret, source, token } from '../test-helpers.js';

const request = (overrides: Record<string, unknown> = {}) => ({
  body: JSON.stringify([pageViewEvent('evt_ctx_000001')]),
  publicSourceKey: source.publicSourceKey,
  origin: 'https://example.com',
  authorization: `Bearer ${token()}`,
  now,
  ...overrides
});

describe('request context stored with the event', () => {
  it('keeps country, browser and the like, and never a visitor identifier', async () => {
    const repositories = createRepositories();
    await ingestBatch(
      request({
        analyticsContext: {
          country: 'DE',
          region: 'BY',
          browser: 'Chrome',
          os: 'macOS',
          device: 'desktop',
          traffic: 'human',
          userAgentFamily: 'Chrome 120',
          taxonomyVersion: 1,
          projectVisitorId: 'visitor-secret',
          dailyVisitorId: 'daily-secret'
        }
      }),
      { repositories, tokenSecret: secret }
    );
    const [stored] = await repositories.listAcceptedEvents();
    expect(stored?.context).toEqual({
      country: 'DE',
      region: 'BY',
      browser: 'Chrome',
      os: 'macOS',
      device: 'desktop',
      traffic: 'human',
      userAgentFamily: 'Chrome 120'
    });
    expect(JSON.stringify(stored)).not.toContain('secret');
  });

  it('stores no context when the request had none, and leaves out an absent region', async () => {
    const repositories = createRepositories();
    await ingestBatch(request(), { repositories, tokenSecret: secret });
    expect((await repositories.listAcceptedEvents())[0]).not.toHaveProperty('context');
    const second = createRepositories();
    await ingestBatch(
      request({
        analyticsContext: {
          country: 'US',
          browser: 'Safari',
          os: 'iOS',
          device: 'mobile',
          traffic: 'human',
          userAgentFamily: 'Safari 17',
          taxonomyVersion: 1
        }
      }),
      { repositories: second, tokenSecret: secret }
    );
    expect((await second.listAcceptedEvents())[0]?.context).not.toHaveProperty('region');
  });
});
