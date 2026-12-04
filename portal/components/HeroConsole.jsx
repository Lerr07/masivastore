"use client";

import { Fragment, useEffect, useRef, useState } from "react";

// [kelas, timestamp, teks] — persis isi statis sebelumnya.
const LINES = [
  ["d", "[04:41:07]", "Loading 11 mods"],
  ["d", "[04:41:08]", "fabric-api, lithium, c2me"],
  ["d", "[04:41:09]", "Preparing level world"],
  ["g", "[04:41:14]", "Done (4.812s)! type help"],
  ["d", "[04:41:20]", "Steve joined the game"],
  ["d", "[04:41:22]", "Elly joined the game"],
];

const HOLD = 2800; // diam setelah semua baris tampil
const BLANK = 520; // jeda kosong sebelum mulai lagi
const STEP = 620; // jeda antar baris

export default function HeroConsole() {
  const [n, setN] = useState(LINES.length);
  const ref = useRef(null);
  const shown = useRef(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t;
    let i = LINES.length;
    const step = () => {
      t = undefined;
      if (document.hidden || !shown.current) return;
      i = i >= LINES.length ? 0 : i + 1;
      setN(i);
      t = setTimeout(step, i === 0 ? BLANK : i === LINES.length ? HOLD : STEP);
    };
    const resume = () => {
      if (!t && !document.hidden && shown.current) step();
    };
    const io = new IntersectionObserver(([e]) => {
      shown.current = e.isIntersecting;
      resume();
    });
    io.observe(ref.current);
    document.addEventListener("visibilitychange", resume);
    t = setTimeout(step, HOLD);
    return () => {
      clearTimeout(t);
      io.disconnect();
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  return (
    <div className="hero-term" aria-hidden="true" ref={ref}>
      <div className="bar">
        <i />
        console
      </div>
      <pre>
        {LINES.slice(0, n).map(([c, ts, text]) => (
          <Fragment key={ts}>
            <span className={c}>
              {ts} {text}
            </span>
            {"\n"}
          </Fragment>
        ))}
        <span className="cur" />
      </pre>
    </div>
  );
}
