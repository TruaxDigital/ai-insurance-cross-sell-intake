// Sign-in has its own loading screen so the app skeleton never shows to someone signed out.
export default function Loading() {
  return <main className="signin" aria-busy="true" />;
}
