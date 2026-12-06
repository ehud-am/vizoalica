import { hrefFor } from '../router.js';
import { useScope } from '../scope/ScopeProvider.js';

/**
 * One click from a page, action or event to starting a goal for it: opens the website's Goals form
 * with the kind and target filled in. A goal belongs to one website, so it is offered only while
 * one website is selected.
 */
export function SetGoalLink({
  kind,
  target
}: {
  kind: 'page' | 'action' | 'event';
  target: string;
}) {
  const { website } = useScope();
  if (!website || website.status === 'disabled') return null;
  return (
    <a
      className="link-button"
      href={hrefFor('manage/websites/:id', website.id, { goalKind: kind, goalTarget: target })}
      aria-label={`Set a goal for ${target}`}
    >
      Set goal
    </a>
  );
}
