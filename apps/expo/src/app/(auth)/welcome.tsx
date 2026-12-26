import type { ScrollViewInstance } from "react-native";
import { useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { WelcomeSlide } from "@acme/app";
import { needsLightText, useAuthConfig, useWelcomeSlides } from "@acme/app";

import { AuthButton } from "~/components/auth/auth-button";
import { SlidePage } from "~/components/auth/welcome-slide";
import { AUTH_START } from "~/lib/auth-steps";
import { appName, BRAND_COLORS } from "~/lib/brand";
import { clientEnv } from "~/lib/env";

/** Shown when staff have no active slides, or on a first launch offline. */
const PLAIN: WelcomeSlide[] = [
  {
    id: "plain",
    layout: "brand",
    title: `Welcome to ${appName}`,
    body: null,
    image: null,
    pictureLabel: null,
    highlight: null,
    link: null,
    backgroundColor: null,
  },
];

/** Text color for a slide with its own background; undefined = the theme's. */
const inkOn = (background: string | null | undefined) =>
  background
    ? BRAND_COLORS[needsLightText(background) ? "dark" : "light"].foreground
    : undefined;

/**
 * What a signed-out person sees when the app opens: the slides staff write in
 * /admin → App Onboarding, with Log in and Sign up on every one.
 */
export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { allowSignups } = useAuthConfig();
  const loaded = useWelcomeSlides({
    storage: AsyncStorage,
    siteUrl: clientEnv.APP_URL,
    cmsUrl: clientEnv.CMS_URL ?? clientEnv.APP_URL,
  });
  const slides = loaded?.length === 0 ? PLAIN : (loaded ?? []);
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);

  // Staff may have removed slides since the copy saved on this phone.
  const index = Math.min(page, Math.max(slides.length - 1, 0));
  const background = slides[index]?.backgroundColor;
  const ink = inkOn(background);

  const goTo = (next: number) => {
    const target = Math.max(0, Math.min(next, slides.length - 1));
    setPage(target);
    pager.current?.scrollTo({ x: target * width, animated: true });
  };

  return (
    <View
      className="bg-background flex-1"
      style={background ? { backgroundColor: background } : undefined}
    >
      {background && (
        <StatusBar style={needsLightText(background) ? "light" : "dark"} />
      )}
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        className="flex-1"
        showsHorizontalScrollIndicator={false}
        bounces={slides.length > 1}
        scrollEventThrottle={16}
        onScroll={(e) =>
          setPage(Math.round(e.nativeEvent.contentOffset.x / width))
        }
        // Keep the same slide in view when the phone turns.
        onLayout={() =>
          pager.current?.scrollTo({ x: index * width, animated: false })
        }
      >
        {slides.map((slide, i) => (
          <SlidePage
            key={slide.id}
            slide={slide}
            ink={inkOn(slide.backgroundColor)}
            width={width}
            top={insets.top}
            active={i === index}
          />
        ))}
      </ScrollView>
      {slides.length > 1 && (
        <Dots count={slides.length} index={index} ink={ink} onChange={goTo} />
      )}
      <View
        className="flex-row gap-3 px-6 pt-6"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="flex-1">
          <AuthButton
            title="Log in"
            variant={allowSignups ? "outline" : "primary"}
            ink={allowSignups ? ink : undefined}
            onPress={() => router.push(AUTH_START.signIn)}
          />
        </View>
        {allowSignups && (
          <View className="flex-1">
            <AuthButton
              title="Sign up"
              onPress={() => router.push(AUTH_START.signUp)}
            />
          </View>
        )}
      </View>
    </View>
  );
}

/** Which slide is showing. Screen readers swipe up and down to change it. */
function Dots({
  count,
  index,
  ink,
  onChange,
}: {
  count: number;
  index: number;
  ink: string | undefined;
  onChange: (index: number) => void;
}) {
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Slide"
      accessibilityValue={{ text: `${index + 1} of ${count}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) =>
        onChange(index + (e.nativeEvent.actionName === "increment" ? 1 : -1))
      }
      className="flex-row justify-center gap-1.5 pt-4"
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          className={`h-1 rounded-full ${i === index ? "bg-foreground w-[18px]" : "bg-border-strong w-1"}`}
          style={
            ink
              ? { backgroundColor: ink, opacity: i === index ? 1 : 0.35 }
              : undefined
          }
        />
      ))}
    </View>
  );
}
