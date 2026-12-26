"use client";

import Link from "next/link";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useForm } from "react-hook-form";

import type { UpdateProfileInput } from "@acme/app";
import {
  updateProfileSchema,
  useAuthConfig,
  useProfile,
  useUpdateProfile,
} from "@acme/app";
import { toast } from "@acme/ui/toast";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";

/**
 * Profile metadata: display name, avatar, job title and contact phone. Saves
 * to `profiles` under RLS and syncs `user_metadata` + the CMS row (see
 * @acme/app useUpdateProfile).
 */
export function ProfileDetailsCard() {
  const profile = useProfile();
  const updateProfile = useUpdateProfile();
  const { phoneSignup } = useAuthConfig();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<UpdateProfileInput>({
    resolver: standardSchemaResolver(updateProfileSchema),
    values: {
      displayName: profile.data?.display_name ?? "",
      firstName: profile.data?.first_name ?? "",
      lastName: profile.data?.last_name ?? "",
      avatarUrl: profile.data?.avatar_url ?? "",
      title: profile.data?.title ?? "",
      phone: profile.data?.phone ?? "",
    },
  });

  async function onSave(values: UpdateProfileInput) {
    const phoneChanged =
      (values.phone ?? "").trim() !== (profile.data?.phone ?? "").trim();
    try {
      await updateProfile.mutateAsync(values);
      if (phoneChanged) {
        // Security-relevant: confirm it prominently (an email notice is sent
        // too — payload/hooks/notify-contact-change.ts).
        toast.success(
          values.phone?.trim()
            ? "Phone number changed"
            : "Phone number removed",
          { position: "top-center" },
        );
      } else {
        toast.success("Profile saved");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          How you appear across the app, and how we can reach you.
        </CardDescription>
      </CardHeader>
      <form onSubmit={(e) => void handleSubmit(onSave)(e)} noValidate>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field data-invalid={errors.displayName ? true : undefined}>
              <FieldLabel htmlFor="displayName">Display name</FieldLabel>
              <Input
                id="displayName"
                autoComplete="name"
                aria-invalid={!!errors.displayName}
                {...register("displayName")}
              />
              <FieldError errors={[errors.displayName]} />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={errors.firstName ? true : undefined}>
                <FieldLabel htmlFor="firstName">First name</FieldLabel>
                <Input
                  id="firstName"
                  autoComplete="given-name"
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
            </div>
            <Field data-invalid={errors.title ? true : undefined}>
              <FieldLabel htmlFor="title">Job title</FieldLabel>
              <Input
                id="title"
                autoComplete="organization-title"
                placeholder="e.g. Product designer"
                aria-invalid={!!errors.title}
                {...register("title")}
              />
              <FieldError errors={[errors.title]} />
            </Field>
            <Field data-invalid={errors.phone ? true : undefined}>
              <FieldLabel htmlFor="phone">Phone</FieldLabel>
              <Input
                id="phone"
                type="tel"
                autoComplete="tel"
                placeholder="+1 555 010 0199"
                aria-invalid={!!errors.phone}
                {...register("phone")}
              />
              <PhoneStatus
                phone={profile.data?.phone}
                verified={Boolean(profile.data?.phone_verified_at)}
                canVerify={phoneSignup !== "off"}
              />
              <FieldError errors={[errors.phone]} />
            </Field>
            <Field data-invalid={errors.avatarUrl ? true : undefined}>
              <FieldLabel htmlFor="avatarUrl">Avatar URL</FieldLabel>
              <Input
                id="avatarUrl"
                type="url"
                placeholder="https://…"
                aria-invalid={!!errors.avatarUrl}
                {...register("avatarUrl")}
              />
              <FieldError errors={[errors.avatarUrl]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6 justify-end">
          <Button
            type="submit"
            disabled={updateProfile.isPending || profile.isLoading || !isDirty}
          >
            {updateProfile.isPending ? "Saving…" : "Save profile"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

/** Whether the saved number is proven, and what that means for logging in. */
function PhoneStatus({
  phone,
  verified,
  canVerify,
}: {
  phone: string | null | undefined;
  verified: boolean;
  canVerify: boolean;
}) {
  if (verified) {
    return (
      <FieldDescription>
        Verified.{" "}
        {canVerify && "You can log in with a code we text to this number. "}
        If you change it here, the old number stops working for that.
      </FieldDescription>
    );
  }
  return (
    <FieldDescription>
      Contact number only. It isn’t used to log in.{" "}
      {canVerify && (
        <Link href="/welcome/phone?from=profile">
          {phone ? "Verify this number" : "Add and verify a number"}
        </Link>
      )}
    </FieldDescription>
  );
}
