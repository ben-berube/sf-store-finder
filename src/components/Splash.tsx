export default function Splash({ label = "Warming up the radar" }: { label?: string }) {
  return (
    <div className="relative grid h-dvh w-full place-items-center overflow-hidden bg-bg">
      <div className="aura" />
      <div className="radar-sweep" />
      <div className="relative flex flex-col items-center gap-4">
        <div
          className="puck"
          data-active="true"
          style={{ ["--size" as string]: "64px", ["--puck" as string]: "#c46b1e" }}
        >
          <span className="puck-ping" />
          <span className="puck-mark">Z</span>
        </div>
        <div className="neon-text text-4xl tracking-wide">ZAP</div>
        <p className="eyebrow">{label}</p>
      </div>
    </div>
  );
}
