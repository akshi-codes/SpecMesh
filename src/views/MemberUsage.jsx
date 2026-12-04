export default function MemberUsage() {
  return (
    <section className="work-surface space-y-4">
      <h2>My Codex usage</h2>
      <p>The personal monitor reads your Codex sessions on this laptop and refreshes every minute. Your usage stays in your operating-system account.</p>
      <a className="underline" href="http://127.0.0.1:4320/" target="_blank" rel="noopener noreferrer">Open my personal dashboard ↗</a>
      <details className="pt-4">
        <summary className="cursor-pointer font-semibold">Set up this laptop</summary>
        <ol className="list-decimal pl-6 space-y-2 mt-3">
          <li>Install Node.js 24 or newer, then <a className="underline" href="/downloads/personal-usage.mjs" download>download the personal monitor</a>.</li>
          <li>In the download folder, run <code>node personal-usage.mjs</code> and leave it running.</li>
          <li>Open the private setup link printed in that terminal. After setup, use the dashboard link above in the same browser.</li>
        </ol>
      </details>
    </section>
  );
}
