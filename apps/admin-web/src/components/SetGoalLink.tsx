import type { GoalKind } from '../api/local-operations.js';
import { hrefFor } from '../router.js';
import { useScope } from '../scope/ScopeProvider.js';

const KIND_WORD: Record<GoalKind, string> = { page: 'page', action: 'click', event: 'event' };

/**
 * One click from a page, action, or event in a report to the goal form of its website, with the
 * kind and target already filled in. Goals belong to one website, so it shows when the report is
 * for one website (chosen above, or the only one in the project) and not for all of them.
 */
export function SetGoalLink({ kind, target }: { kind: GoalKind; target: string }) {
  const scope = useScope();
  const websiteId = scope.websiteId || (scope.websites.length === 1 ? scope.websites[0]!.id : '');
  if (!websiteId) return null;
  return (
    <>
      {' '}
      <a
        className="secondary-text"
        href={hrefFor('manage/websites/:id', websiteId, { goalKind: kind, goalTarget: target })}
        aria-label={`Set a goal for ${KIND_WORD[kind]} ${target}`}
      >
        Set goal
      </a>
    </>
  );
}
