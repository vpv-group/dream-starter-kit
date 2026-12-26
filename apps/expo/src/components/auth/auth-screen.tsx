import type { Href } from "expo-router";
import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";

import { useAuthConfig } from "@acme/app";
import { Text } from "@acme/ui-native/text";

import { useBrandColors } from "~/lib/brand";

/** Which step of sign-up a screen is, for the bar at the top. */
type SignupScreen = "email" | "code" | "phone" | "phoneCode" | "name";
const WITHOUT_PHONE: SignupScreen[] = ["email", "code", "name"];
const WITH_PHONE: SignupScreen[] = [
  "email",
  "code",
  "phone",
  "phoneCode",
  "name",
];

/**
 * The frame every sign-in and sign-up step shares: a round back (or close)
 * button, the sign-up progress bar, a heading, the step itself, and its main
 * button held at the bottom above the keyboard.
 */
export function AuthScreen({
  back,
  backIcon = "back",
  progress,
  art,
  title,
  description,
  children,
  footer,
}: {
  /**
   * Where the round button goes when there is nothing to go back to, or what
   * it does instead; omit for no button.
   */
  back?: Href | (() => void);
  backIcon?: "back" | "close";
  /** Sign-up only. */
  progress?: SignupScreen;
  /** A picture above the heading. */
  art?: ReactNode;
  title?: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      behavior="padding"
      className="bg-background flex-1"
      style={{ paddingTop: insets.top }}
    >
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        {back !== undefined && <BackButton back={back} icon={backIcon} />}
        {progress && <Progress screen={progress} />}
        {art}
        {title && (
          <View className="gap-3 px-6 pt-8">
            <Text
              accessibilityRole="header"
              className="text-[28px] leading-[34px] font-semibold"
            >
              {title}
            </Text>
            {description && (
              <Text className="text-muted-foreground text-[17px] leading-[26px]">
                {description}
              </Text>
            )}
          </View>
        )}
        {children}
      </ScrollView>
      {footer && (
        <View
          className="gap-3 px-6 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        >
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function BackButton({
  back,
  icon,
}: {
  back: Href | (() => void);
  icon: "back" | "close";
}) {
  const router = useRouter();
  const colors = useBrandColors();
  return (
    <View className="px-6 pt-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={icon === "close" ? "Close" : "Back"}
        className="bg-secondary h-11 w-11 items-center justify-center rounded-full active:opacity-70"
        onPress={() => {
          if (typeof back === "function") back();
          else if (router.canGoBack()) router.back();
          else router.replace(back);
        }}
      >
        <SymbolView
          name={
            icon === "close"
              ? { ios: "xmark", android: "close" }
              : { ios: "chevron.left", android: "arrow_back" }
          }
          tintColor={colors.foreground}
          size={20}
        />
      </Pressable>
    </View>
  );
}

function Progress({ screen }: { screen: SignupScreen }) {
  const { phoneSignup } = useAuthConfig();
  const screens =
    phoneSignup === "off" && !screen.startsWith("phone")
      ? WITHOUT_PHONE
      : WITH_PHONE;
  const step = screens.indexOf(screen) + 1;
  return (
    <View
      className="flex-row gap-1.5 px-6 pt-6"
      accessible
      accessibilityLabel={`Step ${step} of ${screens.length}`}
    >
      {screens.map((name, i) => (
        <View
          key={name}
          className={`h-0.5 flex-1 rounded-full ${i < step ? "bg-foreground" : "bg-border"}`}
        />
      ))}
    </View>
  );
}
