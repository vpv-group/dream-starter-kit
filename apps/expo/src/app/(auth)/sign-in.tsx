import { useState } from "react";
import { Alert, View } from "react-native";
import * as Linking from "expo-linking";
import { Link, useRouter } from "expo-router";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { Controller, useForm } from "react-hook-form";

import type { SignInInput } from "@acme/app";
import {
  emailSchema,
  resendSignUpEmail,
  signInSchema,
  signInWithOtp,
  signInWithPassword,
  ssoParamsForEmail,
  useAuthConfig,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import { nativeOAuth, nativeSSO } from "~/lib/auth";
import { useCaptcha } from "~/lib/captcha";
import { setPendingEmail } from "~/lib/pending-auth";
import { supabase } from "~/lib/supabase";

const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong";

export default function SignIn() {
  const settings = useAuthConfig();
  const m = settings.methods;
  // One takeToken() per gated GoTrue call (tokens are single-use).
  const { takeToken } = useCaptcha();
  const [oauth, setOauth] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const router = useRouter();

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({
    resolver: standardSchemaResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const emailMethods = m.password || m.magicLink || m.emailOtp || m.sso;

  function requireEmail(): string | null {
    const email = getValues("email");
    if (!emailSchema.safeParse(email).success) {
      Alert.alert("Enter your email first");
      return null;
    }
    return email;
  }

  async function onSubmit(values: SignInInput) {
    try {
      await signInWithPassword(supabase, values, {
        captchaToken: await takeToken(),
      });
    } catch (e) {
      // As on the website: send a fresh confirmation and finish with it.
      if ((e as { code?: string }).code === "email_not_confirmed") {
        await onUnconfirmed(values.email);
        return;
      }
      Alert.alert("Sign in failed", msg(e));
    }
  }

  async function onUnconfirmed(email: string) {
    let sentAt = 0;
    try {
      await resendSignUpEmail(supabase, email, {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        captchaToken: await takeToken(),
      });
      sentAt = Date.now();
    } catch {
      /* rate-limited: the code screen can re-send */
    }
    await setPendingEmail({ email, mode: "signup", createUser: false, sentAt });
    router.push("/enter-code");
  }

  /** One email with a link and a code; the next screen takes either. */
  async function onEmailSignIn() {
    const email = requireEmail();
    if (!email) return;
    setSending(true);
    try {
      await signInWithOtp(supabase, email, {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        // Sign-in must never create an account (that's the sign-up screen).
        shouldCreateUser: false,
        captchaToken: await takeToken(),
      });
      await setPendingEmail({
        email,
        mode: "otp",
        createUser: false,
        sentAt: Date.now(),
      });
      router.push("/enter-code");
    } catch (e) {
      Alert.alert("Could not send the email", msg(e));
    } finally {
      setSending(false);
    }
  }

  async function onOAuth(provider: "google" | "apple") {
    setOauth(provider);
    try {
      await nativeOAuth(provider);
    } catch (e) {
      Alert.alert("Sign in failed", msg(e));
    } finally {
      setOauth(null);
    }
  }

  async function onSso() {
    const email = requireEmail();
    if (!email) return;
    setOauth("sso");
    try {
      const params = ssoParamsForEmail(email, settings) ?? {
        domain: email.slice(email.lastIndexOf("@") + 1),
      };
      await nativeSSO(params, { captchaToken: await takeToken() });
    } catch (e) {
      Alert.alert("SSO sign-in failed", msg(e));
    } finally {
      setOauth(null);
    }
  }

  return (
    <View className="bg-background flex-1 justify-center gap-4 p-6">
      <Text className="text-3xl font-bold">
        {settings.signInHeading ?? "Welcome back"}
      </Text>

      {emailMethods && (
        <View className="gap-1">
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                placeholder="Email"
                autoCapitalize="none"
                keyboardType="email-address"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
              />
            )}
          />
          {errors.email && (
            <Text className="text-destructive text-sm">
              {errors.email.message}
            </Text>
          )}
        </View>
      )}

      {m.password && (
        <View className="gap-1">
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                placeholder="Password"
                secureTextEntry
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
              />
            )}
          />
          {errors.password && (
            <Text className="text-destructive text-sm">
              {errors.password.message}
            </Text>
          )}
        </View>
      )}

      {m.password && (
        <Button
          title="Sign in"
          loading={isSubmitting}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      )}
      {(m.magicLink || m.emailOtp) && (
        <Button
          title={
            m.magicLink ? "Email me a sign-in link or code" : "Email me a code"
          }
          variant={m.password ? "ghost" : "default"}
          loading={sending}
          onPress={() => void onEmailSignIn()}
        />
      )}

      {(m.google || m.apple || m.sso) && (
        <View className="gap-2">
          {m.google && (
            <Button
              title="Continue with Google"
              variant="outline"
              loading={oauth === "google"}
              onPress={() => void onOAuth("google")}
            />
          )}
          {m.apple && (
            <Button
              title="Continue with Apple"
              variant="outline"
              loading={oauth === "apple"}
              onPress={() => void onOAuth("apple")}
            />
          )}
          {m.sso && (
            <Button
              title={settings.ssoButtonLabel}
              variant="outline"
              loading={oauth === "sso"}
              onPress={() => void onSso()}
            />
          )}
        </View>
      )}

      <View className="flex-row justify-center gap-4">
        {settings.allowSignups && (
          <Link href="/sign-up">
            <Text className="text-primary">Create account</Text>
          </Link>
        )}
        {m.password && (
          <Link href="/forgot-password">
            <Text className="text-muted-foreground">Forgot password?</Text>
          </Link>
        )}
      </View>
    </View>
  );
}
