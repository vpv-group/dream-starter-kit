import { useEffect } from "react";
import { Alert, View } from "react-native";
import { Stack } from "expo-router";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { Controller, useForm } from "react-hook-form";

import type { NamesInput } from "@acme/app";
import { useSession } from "@acme/api";
import {
  namesSchema,
  signOut,
  suggestNames,
  useProfile,
  useSaveNames,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import { useEnterApp } from "~/lib/enter-app";
import { supabase } from "~/lib/supabase";

const FIELDS = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name" },
] as const;

/**
 * The name step after sign-up (the website's /welcome/name), for accounts
 * whose sign-up method didn't ask. Saving runs the after-sign-in steps again,
 * which go on to wherever the person was heading.
 */
export default function YourName() {
  const { user } = useSession();
  const profile = useProfile();
  const saveNames = useSaveNames();
  const enterApp = useEnterApp();
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<NamesInput>({
    resolver: standardSchemaResolver(namesSchema),
    defaultValues: suggestNames(profile.data, user?.user_metadata),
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

  return (
    <View className="bg-background flex-1 justify-center gap-4 p-6">
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <Text className="text-3xl font-bold">What’s your name?</Text>
      {FIELDS.map(({ name, label, autoComplete }) => (
        <View key={name} className="gap-1">
          <Text className="text-sm font-medium">{label}</Text>
          <Controller
            control={control}
            name={name}
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                accessibilityLabel={label}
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
      <Button
        title="Continue"
        loading={isSubmitting}
        onPress={() => void handleSubmit(onSubmit)()}
      />
      <Button
        title="Sign out"
        variant="ghost"
        onPress={() => void signOut(supabase)}
      />
    </View>
  );
}
