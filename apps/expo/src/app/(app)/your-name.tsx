import { useEffect } from "react";
import { Alert, View } from "react-native";
import { Stack } from "expo-router";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { Controller, useForm, useWatch } from "react-hook-form";

import type { NamesInput } from "@acme/app";
import { useSession } from "@acme/api";
import {
  namesSchema,
  signOut,
  suggestNames,
  useAuthConfig,
  useProfile,
  useSaveNames,
} from "@acme/app";

import { AuthButton, AuthLink } from "~/components/auth/auth-button";
import { AuthField } from "~/components/auth/auth-field";
import { AuthScreen } from "~/components/auth/auth-screen";
import { useEnterApp } from "~/lib/enter-app";
import { supabase } from "~/lib/supabase";

const FIELDS = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name" },
] as const;

/**
 * The name step after sign-up (the website's /welcome/name), for accounts
 * whose sign-up method didn't ask. Saving runs the after-sign-in steps again,
 * which show "You're all set" and go on to wherever the person was heading.
 * Staff write the heading and text in /admin → Authentication → Copy.
 */
export default function YourName() {
  const { user } = useSession();
  const profile = useProfile();
  const saveNames = useSaveNames();
  const enterApp = useEnterApp();
  const settings = useAuthConfig();
  const {
    control,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<NamesInput>({
    resolver: standardSchemaResolver(namesSchema),
    defaultValues: suggestNames(profile.data, user?.user_metadata),
  });

  const [firstName, lastName] = useWatch({
    control,
    name: ["firstName", "lastName"],
  });

  // The profile or session can arrive after the first render; never replace
  // what the person has started typing.
  useEffect(() => {
    if (!isDirty) reset(suggestNames(profile.data, user?.user_metadata));
  }, [profile.data, user?.user_metadata, isDirty, reset]);

  async function onSubmit(values: NamesInput) {
    try {
      await saveNames.mutateAsync(values);
    } catch {
      Alert.alert("Couldn’t save your name", "Please try again.");
      return;
    }
    await enterApp();
  }

  const submit = () => void handleSubmit(onSubmit)();
  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <AuthScreen
        progress="name"
        title={settings.nameHeading ?? "What’s your name?"}
        description={settings.nameDescription}
        footer={
          <>
            <AuthLink title="Sign out" onPress={() => void signOut(supabase)} />
            <AuthButton
              title="Continue"
              loading={isSubmitting}
              disabled={!firstName.trim() || !lastName.trim()}
              onPress={submit}
            />
          </>
        }
      >
        <View className="gap-4 px-6 pt-8">
          {FIELDS.map(({ name, label, autoComplete }) => (
            <Controller
              key={name}
              control={control}
              name={name}
              render={({ field: { onChange, onBlur, value, ref } }) => (
                <AuthField
                  ref={ref}
                  label={label}
                  autoComplete={autoComplete}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType={name === "firstName" ? "next" : "done"}
                  submitBehavior={
                    name === "firstName" ? "submit" : "blurAndSubmit"
                  }
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  onSubmitEditing={() =>
                    name === "firstName" ? setFocus("lastName") : submit()
                  }
                  error={errors[name]?.message}
                />
              )}
            />
          ))}
        </View>
      </AuthScreen>
    </>
  );
}
