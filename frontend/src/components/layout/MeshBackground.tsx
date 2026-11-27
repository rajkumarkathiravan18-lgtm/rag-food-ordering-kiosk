export function MeshBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-bg" />
      <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-saffron/30 blur-3xl motion-safe:animate-pulse" />
      <div className="absolute -bottom-32 right-0 h-[28rem] w-[28rem] rounded-full bg-chili/10 blur-3xl" />
      <div className="absolute right-1/3 top-1/3 h-64 w-64 rounded-full bg-leaf/10 blur-3xl" />
    </div>
  );
}
