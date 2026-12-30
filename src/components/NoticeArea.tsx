import { useSessionStore, type Notice } from "../stores/sessionStore";

const textOf = (notice: Notice) => (typeof notice === "string" ? notice : notice.text);
const isBrief = (notice: Notice) => typeof notice !== "string" && !!notice.brief;
const isOver = (notice: Notice) => typeof notice !== "string" && !!notice.over;

/**
 * Messages shown in the page instead of browser alerts: warnings, skipped
 * records, errors. Those about the drawing in front lie over it.
 */
export function NoticeArea({ over = false }: { over?: boolean }) {
  const all = useSessionStore((s) => s.notices);
  const clearNotice = useSessionStore((s) => s.clearNotice);
  const dismissNotice = useSessionStore((s) => s.dismissNotice);
  const notices = all.map((notice, index) => ({ notice, index })).filter(({ notice }) => isOver(notice) === over);
  if (notices.length === 0) return null;
  return (
    <div className={over ? "notice-over" : "notice-area"} role="status">
      {notices.map(({ notice, index }) => (
        <div className={isBrief(notice) ? "notice notice-brief" : "notice"} key={`${index}-${textOf(notice)}`}>
          <span>{textOf(notice)}</span>
          {typeof notice !== "string" && notice.action && (
            <button type="button" className="notice-action" onClick={notice.action.run}>
              {notice.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" title="Dismiss" onClick={() => (over ? clearNotice(notice) : dismissNotice(index))}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
