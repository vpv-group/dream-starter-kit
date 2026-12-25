import { useMemo } from "react";
import { Alert, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { Controller, useForm } from "react-hook-form";

import type { ResetPasswordInput } from "@acme/app";
import {
  makeChangePasswordSchema,
  updatePassword,
  useAuthConfig,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import { supabase } from "~/lib/supabase";

const FIELDS = [
  { name: "password", placeholder: "New password" },
  { name: "confirmPassword", placeholder: "Confirm password" },
] as const;

/**
 * Set a new password, reached from the reset email's link once
 * (auth)/confirm-email.tsx has verified it (the web's /reset-password).
 */
export default function ResetPassword() {
  const router = useRouter();
  const { minPasswordLength } = useAuthConfig();
  const schema = useMemo(
    () => makeChangePasswordSchema(minPasswordLength),
    [minPasswordLength],
  );
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: standardSchemaResolver(schema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit({ password }: ResetPasswordInput) {
    try {
      await updatePassword(supabase, password);
      Alert.alert("Password updated");
      router.replace("/");
    } catch (e) {
      Alert.alert(
        "Could not update password",
        e instanceof Error ? e.message : "Something went wrong",
      );
    }
  }

  return (
    <View className="bg-background flex-1 gap-4 p-6">
      <Stack.Screen options={{ title: "Set a new password" }} />
      {FIELDS.map(({ name, placeholder }) => (
        <View key={name} className="gap-1">
          <Controller
            control={control}
            name={name}
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                placeholder={placeholder}
                accessibilityLabel={placeholder}
                secureTextEntry
                autoComplete="new-password"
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
        title="Update password"
        loading={isSubmitting}
        onPress={() => void handleSubmit(onSubmit)()}
      />
    </View>
  );
}
