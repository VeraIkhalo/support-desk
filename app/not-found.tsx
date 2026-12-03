import Link from "next/link";

export default function NotFound() {
  return (
    <div className="hero py-20">
      <div className="hero-content text-center">
        <div>
          <h1 className="text-3xl font-bold">Page not found</h1>
          <p className="py-4 opacity-70">The page you are looking for does not exist.</p>
          <Link href="/" className="btn btn-primary">Go home</Link>
        </div>
      </div>
    </div>
  );
}
