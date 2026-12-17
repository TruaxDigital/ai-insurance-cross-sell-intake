// Sign-in gets its own blank dark loading screen, so loading /signin never shows the app shell.
export default function Loading() {
  return <main className="signin" aria-busy="true" />;
}
