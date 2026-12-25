"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EXAM_CYCLE_CONFIGS } from "@/lib/exam-configs";
import { apiHttp, extractApiError } from "@/lib/http";

const loginSchema = z.object({
  examCycleId: z.uuid(),
  rollNumber: z.string().trim().min(1, "Roll number is required").max(64),
  password: z.string().optional(),
});

type LoginValues = z.infer<typeof loginSchema>;

export function RollLoginForm() {
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      examCycleId: EXAM_CYCLE_CONFIGS[0]?.id ?? "",
      rollNumber: "",
      password: "",
    },
  });

  const mutation = useMutation({
    mutationFn: (values: LoginValues) =>
      apiHttp<{
        submission: {
          candidateName: string;
          rollNumber: string;
          shiftKey: string;
        };
      }>("/api/submissions/login", {
        method: "POST",
        body: {
          examCycleId: values.examCycleId,
          rollNumber: values.rollNumber,
          password: values.password || undefined,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Loaded scorecard for ${res.submission.candidateName}`);
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  const examCycleId = form.watch("examCycleId");

  return (
    <form
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <Label htmlFor="login-cycle">Exam Cycle</Label>
        <Select
          value={examCycleId}
          onValueChange={(v) => form.setValue("examCycleId", v)}
        >
          <SelectTrigger id="login-cycle">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXAM_CYCLE_CONFIGS.map((cycle) => (
              <SelectItem key={cycle.id} value={cycle.id}>
                {cycle.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="login-roll">Roll Number</Label>
          <Input
            id="login-roll"
            placeholder="e.g. 2201099887"
            {...form.register("rollNumber")}
          />
          {form.formState.errors.rollNumber && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {form.formState.errors.rollNumber.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password">Password (if set)</Label>
          <Input
            id="login-password"
            type="password"
            placeholder="Optional password"
            {...form.register("password")}
          />
        </div>
      </div>

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Checking..." : "Retrieve Scorecard"}
      </Button>
    </form>
  );
}
