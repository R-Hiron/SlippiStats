import React, { useEffect, useMemo, useState } from "react";
import { stockIconSrc, stageBackgroundSrc } from "../clips/clipSettings";

function fmtPct(n, digits = 1) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(digits)}%`;
}

function fmtNum(n) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return Number(n).toLocaleString();
}

function Highlight({ children }) {
  return <span className="wrap-hl">{children}</span>;
}

function ProgressBar({ index, total }) {
  const pct = ((index + 1) / total) * 100;
  return (
    <div className="wrap-progress">
      <div className="wrap-progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function StatBars({ items, maxGames }) {
  const ceiling = Math.max(1, maxGames || Math.max(...items.map((i) => i.games), 1));
  return (
    <div className="wrap-bars">
      {items.map((item) => (
        <div key={item.name || item.shortName} className="wrap-bar-row">
          <div className="wrap-bar-label">
            {item.iconSrc ? (
              <img src={item.iconSrc} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
            ) : null}
            <span>{item.shortName || item.name}</span>
          </div>
          <div className="wrap-bar-tracks">
            <div className="wrap-bar-track">
              <div
                className="wrap-bar-fill wrap-bar-games"
                style={{ width: `${(item.games / ceiling) * 100}%` }}
              />
              <span>{fmtNum(item.games)} games</span>
            </div>
            <div className="wrap-bar-track thin">
              <div
                className="wrap-bar-fill wrap-bar-wr"
                style={{ width: `${Math.min(100, item.winRate || 0)}%` }}
              />
              <span>{fmtPct(item.winRate)}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function SlideShell({ children, footer }) {
  return (
    <div className="wrap-slide">
      <div className="wrap-confetti" aria-hidden="true" />
      <div className="wrap-slide-body">{children}</div>
      {footer}
    </div>
  );
}

export default function YearWrap({ folder, playerTag, theme, onBack }) {
  const year = new Date().getFullYear();
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState({ processed: 0, total: 0, phase: "scan" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const unsub = window.api.onYearWrapProgress((p) => setProgress(p || { processed: 0, total: 0 }));
    return typeof unsub === "function" ? unsub : undefined;
  }, []);

  const load = async (force = false) => {
    setLoading(true);
    setError("");
    setSlide(0);
    const res = await window.api.getYearWrap(folder, playerTag, { year, force });
    if (res?.error) {
      setError(res.error);
      setData(null);
    } else {
      setData(res);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!folder || !playerTag) {
      setLoading(false);
      setError("Select a folder and enter your player tag first.");
      return;
    }
    load(false);
  }, [folder, playerTag, year]);

  const slides = useMemo(() => {
    if (!data || data.empty) return [];
    const o = data.overview;
    const d = data.details;
    const s = data.summary;

    return [
      {
        id: "overview",
        render: () => (
          <SlideShell>
            <p className="wrap-lead">
              {year} was another great year for Melee, but how did you do these past 12 months?
            </p>
            <p>
              You played a total of <Highlight>{fmtNum(o.games)}</Highlight> games, for a whopping{" "}
              <Highlight>{fmtNum(o.frames)}</Highlight> frames.
            </p>
            <p>
              That&apos;s more than <Highlight>{fmtNum(o.hours)}</Highlight> hours of Melee!
            </p>
            <p>
              Your global winrate was <Highlight>{fmtPct(o.winRate)}</Highlight>
            </p>
            <p className="wrap-flavor">{o.encouragement}</p>
          </SlideShell>
        ),
      },
      {
        id: "details",
        render: () => (
          <SlideShell>
            <p className="wrap-lead">Let&apos;s see some details.</p>
            <p>
              Throughout {year}, you averaged <Highlight>{fmtNum(d.avgIpm)}</Highlight> actions per
              minute.
            </p>
            <p className="wrap-flavor">{d.ipmFlavor}</p>
            <p>
              You won neutral on <Highlight>{fmtPct(d.neutralWinPct, 0)}</Highlight> of your
              exchanges.
            </p>
            <p>
              When you did, you got an average <Highlight>{fmtNum(d.damagePerOpening)}%</Highlight>{" "}
              out of it.
            </p>
            <p>
              Finally, your global Openings per Kill was{" "}
              <Highlight>{d.openingsPerKill ?? "—"}</Highlight>
            </p>
            <p>
              for a total of <Highlight>{fmtNum(d.totalKills)}</Highlight> kills.
            </p>
          </SlideShell>
        ),
      },
      {
        id: "characters",
        render: () => (
          <SlideShell
            footer={
              data.topCharacters[0] ? (
                <img
                  className="wrap-mascot"
                  src={stockIconSrc(data.topCharacters[0].name, theme)}
                  alt=""
                />
              ) : null
            }
          >
            <p className="wrap-lead">Who did you play this year?</p>
            <p>
              These were your <Highlight>top 5</Highlight> most picked characters:
            </p>
            <StatBars
              items={data.topCharacters.map((c) => ({
                ...c,
                iconSrc: stockIconSrc(c.name, theme),
              }))}
              maxGames={data.topCharacters[0]?.games}
            />
          </SlideShell>
        ),
      },
      {
        id: "matchups",
        render: () => (
          <SlideShell
            footer={
              data.topMatchups[0] ? (
                <img
                  className="wrap-mascot"
                  src={stockIconSrc(data.topMatchups[0].name, theme)}
                  alt=""
                />
              ) : null
            }
          >
            <p className="wrap-lead">And who did you fight?</p>
            <p>Here are your {year}&apos;s most common matchups:</p>
            <StatBars
              items={data.topMatchups.map((c) => ({
                ...c,
                iconSrc: stockIconSrc(c.name, theme),
              }))}
              maxGames={data.topMatchups[0]?.games}
            />
          </SlideShell>
        ),
      },
      {
        id: "stages",
        render: () => (
          <SlideShell
            footer={
              data.topStages[0] ? (
                <div
                  className="wrap-stage-art"
                  style={{
                    backgroundImage: `url("${stageBackgroundSrc(data.topStages[0].slug)}")`,
                  }}
                />
              ) : null
            }
          >
            <p className="wrap-lead">And what about stages?</p>
            <p>This is how you did on each one:</p>
            <StatBars items={data.topStages} maxGames={data.topStages[0]?.games} />
          </SlideShell>
        ),
      },
      {
        id: "opponents",
        render: () => (
          <SlideShell>
            <p className="wrap-lead">
              In {year}, you played <Highlight>{fmtNum(data.opponents.uniqueCount)}</Highlight>{" "}
              different players. But these ones stood out:
            </p>
            <StatBars
              items={data.opponents.top.map((o) => ({
                name: o.name,
                shortName: o.name,
                games: o.games,
                winRate: o.winRate,
              }))}
              maxGames={data.opponents.top[0]?.games}
            />
          </SlideShell>
        ),
      },
      {
        id: "summary",
        render: () => (
          <SlideShell
            footer={
              s.mostPlayedCharacter ? (
                <img
                  className="wrap-mascot large"
                  src={stockIconSrc(s.mostPlayedCharacter.name, theme)}
                  alt=""
                />
              ) : null
            }
          >
            <h2 className="wrap-title">
              {data.playerDisplayName}&apos;s {year} Slippi Wrap
            </h2>
            <p>
              You played a total of <Highlight>{fmtNum(s.games)}</Highlight> games, for a whopping{" "}
              <Highlight>{fmtNum(s.hours)}</Highlight> hours of Melee!
            </p>
            <p>
              Averaging <Highlight>{s.openingsPerKill ?? "—"}</Highlight> Openings per Kill, you had
              a final toll of <Highlight>{fmtNum(s.totalKills)}</Highlight> KOs.
            </p>
            <p>
              Your global winrate was <Highlight>{fmtPct(s.winRate)}</Highlight>.
            </p>
            {s.mostPlayedCharacter && (
              <p>
                Your most played character was{" "}
                <Highlight>{s.mostPlayedCharacter.shortName}</Highlight>, with whom you played{" "}
                <Highlight>{fmtNum(s.mostPlayedCharacter.games)}</Highlight> games and won{" "}
                <Highlight>{fmtPct(s.mostPlayedCharacter.winRate)}</Highlight> of those.
              </p>
            )}
            {s.greatestOpponent && (
              <p>
                <Highlight>{s.greatestOpponent.name}</Highlight> was your greatest opponent, beating
                them <Highlight>{fmtPct(s.greatestOpponent.winRate)}</Highlight> of the{" "}
                <Highlight>{fmtNum(s.greatestOpponent.games)}</Highlight> matches played.
              </p>
            )}
          </SlideShell>
        ),
      },
    ];
  }, [data, theme, year]);

  const totalSlides = slides.length;
  const canPrev = slide > 0;
  const canNext = slide < totalSlides - 1;

  return (
    <div className="year-wrap">
      <div className="year-wrap-toolbar">
        <button type="button" className="btn-secondary" onClick={onBack}>
          ← Back
        </button>
        <div className="year-wrap-toolbar-right">
          {data?.fromCache ? <span className="wrap-cache-pill">Cached</span> : null}
          <button
            type="button"
            className="btn-secondary"
            disabled={loading}
            onClick={() => load(true)}
          >
            Rebuild
          </button>
        </div>
      </div>

      {loading && (
        <div className="wrap-loading">
          <div className="spinner" />
          <p>
            {progress.phase === "cache"
              ? "Loading cached Year Wrap..."
              : progress.total > 0
                ? `Scanning ${year} replays ${progress.processed} / ${progress.total}`
                : `Building your ${year} Year Wrap...`}
          </p>
        </div>
      )}

      {!loading && error && <p className="clip-error">{error}</p>}

      {!loading && data?.empty && (
        <div className="wrap-empty">
          <h2>{year} Year Wrap</h2>
          <p>{data.message || `No games found for ${year}.`}</p>
        </div>
      )}

      {!loading && data && !data.empty && totalSlides > 0 && (
        <div className="wrap-stage">
          <ProgressBar index={slide} total={totalSlides} />
          <div
            className="wrap-card"
            onClick={() => canNext && setSlide((s) => s + 1)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" && canNext) setSlide((s) => s + 1);
              if (e.key === "ArrowLeft" && canPrev) setSlide((s) => s - 1);
            }}
            role="button"
            tabIndex={0}
          >
            {slides[slide].render()}
          </div>
          <div className="wrap-nav">
            <button
              type="button"
              className="btn-secondary"
              disabled={!canPrev}
              onClick={() => setSlide((s) => Math.max(0, s - 1))}
            >
              Prev
            </button>
            <span>
              {slide + 1} / {totalSlides}
            </span>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => setSlide((s) => Math.min(totalSlides - 1, s + 1))}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
