/** A valid site profile, as an assistant would write it. */
export const PROFILE = {
  version: 1,
  site: {
    url: 'https://shop.example',
    name: 'Shop',
    summary: 'An online shop for hiking boots with a free trial of a boot-fitting service.',
    audience: 'Hikers buying boots',
    siteType: 'online shop'
  },
  crawl: {
    startedAt: '2026-12-20T10:00:00Z',
    startUrl: 'https://shop.example',
    pagesVisited: 3,
    limit: 40,
    complete: true,
    blocked: [{ path: '/account', reason: 'login wall' }],
    skipped: [{ path: '/blog/page/9', reason: 'page budget' }]
  },
  pages: [
    { path: '/', title: 'Home', kind: 'home', summary: 'Landing page with the offer.' },
    { path: '/pricing', title: 'Pricing', kind: 'pricing', summary: 'Plans and prices.' },
    { path: '/signup', title: 'Sign up', kind: 'signup', summary: 'Start a free trial.' }
  ],
  ctas: [
    {
      id: 'start-trial',
      label: 'Start free trial',
      type: 'button',
      page: '/pricing',
      target: '/signup',
      intent: 'signup',
      priority: 1,
      reason: 'Primary button on the pricing page.'
    },
    {
      id: 'see-pricing',
      label: 'See pricing',
      type: 'link',
      page: '/',
      target: '/pricing',
      intent: 'learn_more',
      priority: 2,
      reason: 'Main link in the home page hero.'
    }
  ],
  funnels: [
    {
      id: 'trial',
      name: 'Trial',
      rationale: 'Visitors go from the offer to pricing to a trial.',
      steps: [
        { label: 'Pricing', kind: 'page', target: '/pricing' },
        {
          label: 'Start free trial',
          kind: 'click',
          target: 'Start free trial',
          cta: 'start-trial'
        },
        { label: 'Signed up', kind: 'event', target: 'signup' }
      ]
    }
  ],
  questions: ['Is the blog part of the main offer?']
};
