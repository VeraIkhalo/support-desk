"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { UserDTO } from "@/lib/types";

type Mode = "login" | "register";

export default function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const isLogin = mode === "login";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const body = isLogin ? { email: form.email, password: form.password } : form;
      const { user } = await api<{ user: UserDTO }>(`/api/auth/${mode}`, { method: "POST", json: body });
      const next = params.get("next");
      const fallback = user.role === "agent" ? "/agent" : "/tickets";
      const target = next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
      router.replace(target);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.details ?? {});
      } else {
        setError("Network error. Please try again.");
      }
      setPending(false);
    }
  }

  function fillDemo(email: string) {
    setForm({ name: "", email, password: "demo1234" });
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="mx-auto mt-4 w-full max-w-md sm:mt-12">
      <div className="card bg-base-100 shadow-sm">
        <form onSubmit={onSubmit} className="card-body gap-4" noValidate>
          <div>
            <h1 className="text-2xl font-bold">{isLogin ? "Welcome back" : "Create your account"}</h1>
            <p className="text-sm opacity-70">
              {isLogin ? "Log in to manage your support tickets." : "Sign up to open support tickets."}
            </p>
          </div>

          {error && (
            <div role="alert" className="alert alert-error alert-soft text-sm">
              <span>{error}</span>
            </div>
          )}

          {!isLogin && (
            <label className="form-control w-full">
              <span className="label-text mb-1 block text-sm font-medium">Name</span>
              <input className={`input w-full ${fieldErrors.name ? "input-error" : ""}`} value={form.name} onChange={set("name")} autoComplete="name" required />
              {fieldErrors.name && <span className="mt-1 block text-xs text-error">{fieldErrors.name}</span>}
            </label>
          )}

          <label className="form-control w-full">
            <span className="label-text mb-1 block text-sm font-medium">Email</span>
            <input type="email" className={`input w-full ${fieldErrors.email ? "input-error" : ""}`} value={form.email} onChange={set("email")} autoComplete="email" required />
            {fieldErrors.email && <span className="mt-1 block text-xs text-error">{fieldErrors.email}</span>}
          </label>

          <label className="form-control w-full">
            <span className="label-text mb-1 block text-sm font-medium">Password</span>
            <input type="password" className={`input w-full ${fieldErrors.password ? "input-error" : ""}`} value={form.password} onChange={set("password")} autoComplete={isLogin ? "current-password" : "new-password"} required />
            {fieldErrors.password && <span className="mt-1 block text-xs text-error">{fieldErrors.password}</span>}
          </label>

          <button type="submit" className="btn btn-primary w-full" disabled={pending}>
            {pending && <span className="loading loading-spinner loading-sm" />}
            {isLogin ? "Log in" : "Create account"}
          </button>

          <p className="text-center text-sm">
            {isLogin ? "No account yet? " : "Already have an account? "}
            <Link className="link link-primary" href={isLogin ? "/register" : "/login"}>
              {isLogin ? "Sign up" : "Log in"}
            </Link>
          </p>

          {isLogin && (
            <div className="rounded-box bg-base-200 p-3 text-sm">
              <div className="mb-2 font-medium">Demo accounts <span className="opacity-60">(password: demo1234)</span></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-xs" onClick={() => fillDemo("customer@demo.com")}>customer@demo.com</button>
                <button type="button" className="btn btn-xs" onClick={() => fillDemo("agent@demo.com")}>agent@demo.com</button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
