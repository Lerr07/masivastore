import { features } from "@/lib/config";

const icons = {
  console: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9l3 3-3 3M13 15h4" /></>,
  backup: <><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /><path d="M12 8v4l3 2" /></>,
  files: <path d="M3 7h6l2 2h10v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z" />,
  quota: <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />,
  cron: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6" /><path d="M17 6.5a3 3 0 0 1 0 5.6M19 20c0-2.5-1-4.5-2.6-5.6" /></>,
};

export default function Features() {
  return (
    <div className="grid-2">
      {features.map((f) => (
        <article key={f.icon} className="feat">
          <div className="ico" aria-hidden="true">
            <svg viewBox="0 0 24 24">{icons[f.icon]}</svg>
          </div>
          <div className="feat-txt">
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
