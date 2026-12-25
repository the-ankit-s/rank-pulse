"use client";

import {
  type HelloResponse,
  helloResponseSchema,
  validationErrorResponseSchema,
} from "@repo/shared";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

async function callHelloApi(name: string): Promise<HelloResponse> {
  const response = await api.api.hello.$get({
    query: name.length > 0 ? { name } : {},
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const validationError = validationErrorResponseSchema.safeParse(payload);
    if (validationError.success) {
      const message = validationError.data.issues
        .flatMap((group) => group.issues.map((issue) => issue.message))
        .join(", ");
      throw new Error(message || validationError.data.error);
    }
    throw new Error(`Request failed with status ${response.status}`);
  }

  const parsed = helloResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("API returned an unexpected response shape.");
  }
  return parsed.data;
}

export function GreetingTester() {
  const [name, setName] = useState("Bun");
  const mutation = useMutation({
    mutationFn: callHelloApi,
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate(name);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3">
      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter a name"
          aria-label="Name"
          className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
        />
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Calling..." : "Call API"}
        </Button>
      </div>

      {mutation.data && (
        <pre className="overflow-x-auto rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-200">
          {JSON.stringify(mutation.data, null, 2)}
        </pre>
      )}

      {mutation.error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
          {mutation.error instanceof Error
            ? mutation.error.message
            : "Could not reach the Hono API."}
        </p>
      )}
    </form>
  );
}
