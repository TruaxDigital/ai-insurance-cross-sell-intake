import { TopBar } from "../TopBar";
import type { NavKey } from "./nav";

// Route loading screens. Next shows these the moment a page is clicked, while
// the server pulls from HubSpot, so the app answers at once. Same shell and
// layout as the real page, so nothing jumps when the content lands.

type Layout = "today" | "book" | "form" | "chat" | "service";

const Line = ({ w, h = 14 }: { w: string | number; h?: number }) => <span className="skel-line" style={{ width: w, height: h }} />;

function Card({ lines = 3, tall = false }: { lines?: number; tall?: boolean }) {
  return (
    <div className="card skel-card" style={tall ? { minHeight: 320 } : undefined}>
      <Line w="40%" h={20} />
      {Array.from({ length: lines }, (_, i) => <Line key={i} w={`${[92, 78, 64, 85, 70][i % 5]}%`} />)}
    </div>
  );
}

function Tiles() {
  return (
    <div className="pace">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tile skel-card"><Line w="55%" h={12} /><Line w="40%" h={34} /><Line w="100%" h={8} /><Line w="70%" h={12} /></div>
      ))}
    </div>
  );
}

export function PageSkeleton({ current, layout, label }: { current: NavKey; layout: Layout; label: string }) {
  return (
    <>
      <TopBar email="" current={current} />
      {layout !== "chat" && (
        <div className="hero" aria-hidden="true">
          <div className="hero-inner skel-hero"><Line w="min(420px, 70%)" h={34} /><Line w="min(560px, 90%)" h={14} /></div>
        </div>
      )}
      <main className={layout === "chat" ? "buddy-page" : "today-page"} aria-busy="true">
        <p className="sr-only" role="status">Loading {label}.</p>
        <div className="skel-wrap" aria-hidden="true">
          {layout === "today" && (
            <>
              <div className="brief skel-brief"><Line w={120} h={12} /><Line w="80%" h={16} /><Line w="66%" h={16} /><Line w={180} h={44} /></div>
              <Tiles />
              <div className="today-cols"><Card lines={5} tall /><Card lines={4} /></div>
            </>
          )}
          {layout === "book" && (<><Tiles /><Card lines={4} /><Card lines={5} tall /></>)}
          {layout === "form" && (<><Card lines={2} /><Card lines={5} tall /></>)}
          {layout === "service" && (<><Card lines={5} tall /><Card lines={3} /></>)}
          {layout === "chat" && <div className="card skel-card" style={{ minHeight: "min(640px, 70dvh)" }}><Line w="50%" h={20} /><Line w="70%" /></div>}
        </div>
      </main>
    </>
  );
}
