import Link from "next/link";

export default function Home() {
  return (
    <main>
      <h1>ExampleHR — Time-Off</h1>
      <p>Employees view per-cell balances and request leave; managers approve with
        the balance valid at the moment of decision.</p>
      <ul>
        <li>
          <Link href="/timeoff">Employee view</Link> — balances, request form, my
          requests
        </li>
        <li>
          <Link href="/manager">Manager review</Link> — pending queue, approve/deny
        </li>
      </ul>
    </main>
  );
}
