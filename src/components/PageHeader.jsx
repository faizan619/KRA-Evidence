import Link from "next/link";
import Icon from "./Icon";

export default function PageHeader({ title, subtitle, back, actions }) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2">
        {back && (
          <Link href={back} aria-label="Back" className="-ml-2 rounded-full p-2 text-gray-500 hover:bg-gray-200/60">
            <Icon name="back" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-gray-900 md:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
