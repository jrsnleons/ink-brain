export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center gap-3 bg-bg">
      <svg
        width="26"
        height="26"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#A78BFA"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 20c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />
        <path d="M14 16c2 1 4 2 6 1" />
      </svg>
      <h1 className="font-serif text-2xl font-semibold text-text-strong">
        Inkbrain
      </h1>
    </main>
  );
}
