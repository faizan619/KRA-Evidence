import Link from "next/link";

// Shown when an admin opens the dashboard of someone who hasn't set up their KRA.
export default function NoKra({ name, userId }) {
  return (
    <div className="card p-6 text-center">
      <h2 className="font-semibold">{name} hasn&apos;t set up their KRA yet</h2>
      <p className="mt-1 text-sm text-gray-600">They&apos;ll be asked at their next login, or you can do it for them.</p>
      <Link href={`/my-kra?user=${userId}`} className="btn-primary mt-3">Set up their KRA</Link>
    </div>
  );
}
