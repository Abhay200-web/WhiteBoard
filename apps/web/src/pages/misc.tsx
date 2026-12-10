import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1 className="font-serif text-[19.8px] font-semibold">Page not found</h1>
        <Link to="/" className="mt-2 inline-block text-accent underline">
          Go home
        </Link>
      </div>
    </main>
  );
}
