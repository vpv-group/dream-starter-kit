"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useForm } from "react-hook-form";

import type { NamesInput } from "@acme/app";
import { namesSchema, useSaveNames } from "@acme/app";
import { toast } from "@acme/ui/toast";

import { StepHeading } from "~/components/onboarding/onboarding-shell";
import { Button } from "~/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";

/** First and last name, then back to /welcome for where to go next. */
export function NameStepForm({
  initial,
  next,
  heading,
  description,
}: {
  initial: NamesInput;
  next: string;
  /** Staff copy (authentication settings → Copy). */
  heading: string | null;
  description: string | null;
}) {
  const saveNames = useSaveNames();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<NamesInput>({
    resolver: standardSchemaResolver(namesSchema),
    defaultValues: initial,
  });
  const busy = isSubmitting || (isSubmitSuccessful && saveNames.isSuccess);

  async function onSubmit(values: NamesInput) {
    try {
      await saveNames.mutateAsync(values);
      window.location.assign(next);
    } catch {
      toast.error("Couldn’t save your name. Please try again.");
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(onSubmit)(e)}
      noValidate
      className="flex flex-col gap-6"
    >
      <StepHeading
        title={heading ?? "What’s your name?"}
        description={description ?? undefined}
      />
      <FieldGroup className="gap-5">
        <Field data-invalid={errors.firstName ? true : undefined}>
          <FieldLabel htmlFor="firstName">First name</FieldLabel>
          <Input
            id="firstName"
            autoComplete="given-name"
            autoFocus
            aria-invalid={!!errors.firstName}
            {...register("firstName")}
          />
          <FieldError errors={[errors.firstName]} />
        </Field>
        <Field data-invalid={errors.lastName ? true : undefined}>
          <FieldLabel htmlFor="lastName">Last name</FieldLabel>
          <Input
            id="lastName"
            autoComplete="family-name"
            aria-invalid={!!errors.lastName}
            {...register("lastName")}
          />
          <FieldError errors={[errors.lastName]} />
        </Field>
      </FieldGroup>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : null}
        Continue
      </Button>
    </form>
  );
}
