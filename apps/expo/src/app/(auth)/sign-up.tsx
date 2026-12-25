import { useState } from "react";
import { Alert, View } from "react-native";
import * as Linking from "expo-linking";
import { Link, useRouter } from "expo-router";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { Controller, useForm } from "react-hook-form";

import type { SignUpInput } from "@acme/app";
import {
  isEmailDomainAllowed,
  makeSignUpSchema,
  signInWithOtp,
  signUpWithPassword,
  useAuthConfig,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import type { PendingEmail } from "~/lib/pending-auth";
import { nativeOAuth } from "~/lib/auth";
import { useCaptcha } from "~/lib/captcha";
import { setPendingEmail } from "~/lib/pending-auth";
import { supabase } from "~/lib/supabase";

const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong";

const NAME_FIELDS = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name" },
] as const;

export default function SignUp() {
  const settings = useAuthConfig();
  const m = settings.methods;
  // One takeToken() per gated GoTrue call (tokens are single-use).
  const { takeToken } = useCaptcha();
  const router = useRouter();
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SignUpInput>({
    resolver: standardSchemaResolver(
      makeSignUpSchema({ minPasswordLength: settings.minPasswordLength }),
    ),
    defaultValues: { firstName: "", lastName: "", email: "", password: "" },
  });

  const passwordlessSignup = m.magicLink || m.emailOtp;

  function gate(email: string): boolean {
    if (settings.requireTermsAcceptance && !acceptTerms) {
      Alert.alert("Please accept the terms to continue");
      return false;
    }
    if (!isEmailDomainAllowed(email, settings)) {
      Alert.alert("Sign-ups from that email domain aren't allowed");
      return false;
    }
    return true;
  }

  /** The email is out: its link or its code finishes on the next screen. */
  async function checkEmail(email: string, mode: PendingEmail["mode"]) {
    await setPendingEmail({
      email,
      mode,
      createUser: mode === "otp",
      sentAt: Date.now(),
    });
    router.push("/enter-code");
  }

  async function onSubmit(values: SignUpInput) {
    if (!gate(values.email)) return;
    try {
      const { session } = await signUpWithPassword(supabase, values, {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        captchaToken: await takeToken(),
      });
      // With confirmations off there's a session already — AuthGate redirects.
      if (!session) await checkEmail(values.email, "signup");
    } catch (e) {
      Alert.alert("Sign up failed", msg(e));
    }
  }

  async function onPasswordlessSignup() {
    const { email, firstName, lastName } = getValues();
    if (!gate(email)) return;
    setSendingLink(true);
    try {
      await signInWithOtp(supabase, email, {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        // Sign-up screen (gated by `gate()` above): creating the account is intended.
        shouldCreateUser: true,
        names: { firstName, lastName },
        captchaToken: await takeToken(),
      });
      await checkEmail(email, "otp");
    } catch (e) {
      Alert.alert("Could not send the email", msg(e));
    } finally {
      setSendingLink(false);
    }
  }

  async function onOAuth(provider: "google" | "apple") {
    if (settings.requireTermsAcceptance && !acceptTerms) {
      Alert.alert("Please accept the terms to continue");
      return;
    }
    try {
      await nativeOAuth(provider);
    } catch (e) {
      Alert.alert("Sign up failed", msg(e));
    }
  }

  const hasEmailForm = m.password || passwordlessSignup;

  return (
    <View className="bg-background flex-1 justify-center gap-4 p-6">
      <Text className="text-3xl font-bold">
        {settings.signUpHeading ?? "Create account"}
      </Text>

      {hasEmailForm && (
        <>
          {NAME_FIELDS.map(({ name, label, autoComplete }) => (
            <View key={name} className="gap-1">
              <Controller
                control={control}
                name={name}
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    placeholder={label}
                    autoComplete={autoComplete}
                    autoCapitalize="words"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                  />
                )}
              />
              {errors[name] && (
                <Text className="text-destructive text-sm">
                  {errors[name].message}
                </Text>
              )}
            </View>
          ))}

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
        </>
      )}

      {settings.requireTermsAcceptance && (
        <Text
          className="text-muted-foreground text-sm"
          onPress={() => setAcceptTerms((v) => !v)}
        >
          {acceptTerms ? "☑" : "☐"} I agree to the Terms of Service and Privacy
          Policy
        </Text>
      )}

      {m.password && (
        <Button
          title="Create account"
          loading={isSubmitting}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      )}
      {passwordlessSignup && (
        <Button
          title={
            m.magicLink ? "Email me a sign-up link or code" : "Email me a code"
          }
          variant={m.password ? "ghost" : "default"}
          loading={sendingLink}
          onPress={() => void onPasswordlessSignup()}
        />
      )}

      {(m.google || m.apple) && (
        <View className="gap-2">
          {m.google && (
            <Button
              title="Continue with Google"
              variant="outline"
              onPress={() => void onOAuth("google")}
            />
          )}
          {m.apple && (
            <Button
              title="Continue with Apple"
              variant="outline"
              onPress={() => void onOAuth("apple")}
            />
          )}
        </View>
      )}

      <View className="flex-row justify-center">
        <Link href="/sign-in">
          <Text className="text-primary">Already have an account? Sign in</Text>
        </Link>
      </View>
    </View>
  );
}
