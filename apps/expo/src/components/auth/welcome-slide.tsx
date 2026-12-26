import { useState } from "react";
import {
  Image,
  Text as PlainText,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { SymbolView } from "expo-symbols";
import * as WebBrowser from "expo-web-browser";

import type { WelcomeSlide } from "@acme/app";

import { useBrandColors } from "~/lib/brand";

/** The app icon doubles as the brand mark; swap it when you rebrand. */
const APP_ICON =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("../../../assets/icon.png") as number;
/** A rising line, white so it can be tinted with the theme. */
const CURVE =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("../../../assets/welcome-curve.png") as number;

/** The phone's own serif, in italic, for the lines a customer would say. */
const SERIF = {
  fontFamily: Platform.OS === "android" ? "serif" : "Georgia",
  fontStyle: "italic",
} as const;

interface SlideProps {
  slide: WelcomeSlide;
  /** Text color when the slide has its own background. */
  ink: string | undefined;
}

/** One page of the welcome slides. */
export function SlidePage({
  slide,
  ink,
  width,
  top,
  active,
}: SlideProps & { width: number; top: number; active: boolean }) {
  return (
    <ScrollView
      style={{ width, backgroundColor: slide.backgroundColor ?? undefined }}
      // Larger text sizes and small phones scroll; otherwise it fills the page.
      contentContainerStyle={{ flexGrow: 1, paddingTop: top }}
      alwaysBounceVertical={false}
      showsVerticalScrollIndicator={false}
      // Off-screen slides stay out of the screen reader's way.
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
    >
      {slide.layout === "picture" ? (
        <PictureSlide slide={slide} ink={ink} />
      ) : (
        <BrandSlide slide={slide} ink={ink} />
      )}
    </ScrollView>
  );
}

function BrandSlide({ slide, ink }: SlideProps) {
  return (
    <View className="flex-1 items-center justify-center gap-7 px-6 py-8">
      <View className="shadow-brand/30 rounded-[20px] shadow-2xl">
        <Image
          source={APP_ICON}
          style={{ width: 88, height: 88, borderRadius: 20 }}
          accessibilityIgnoresInvertColors
        />
      </View>
      <PlainText
        accessibilityRole="header"
        className="text-foreground text-center text-[32px] leading-[38px] font-semibold"
        style={ink ? { color: ink } : undefined}
      >
        {slide.title}
      </PlainText>
      {slide.body && <Body text={slide.body} ink={ink} />}
      {slide.link && <SlideLink link={slide.link} ink={ink} accent />}
    </View>
  );
}

function PictureSlide({ slide, ink }: SlideProps) {
  const colors = useBrandColors();
  return (
    <View className="flex-1">
      <PlainText
        accessibilityRole="header"
        className="text-foreground px-6 pt-8 text-[32px] leading-[38px]"
        style={[SERIF, ink ? { color: ink } : undefined]}
      >
        {slide.title}
      </PlainText>
      <View className="min-h-[300px] flex-1 items-center justify-center py-6">
        <Image
          source={CURVE}
          resizeMode="stretch"
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            opacity: 0.6,
            tintColor: ink ?? colors.primary,
          }}
          accessible={false}
          accessibilityIgnoresInvertColors
        />
        <View className="items-center">
          <SlidePicture image={slide.image} />
          {slide.pictureLabel && (
            <View className="bg-primary-deep absolute -bottom-3 rounded-full px-4 py-2">
              <PlainText className="text-primary-on-ink text-sm font-semibold">
                {slide.pictureLabel}
              </PlainText>
            </View>
          )}
        </View>
      </View>
      <View className="items-center gap-2 px-6">
        {slide.highlight && (
          <PlainText
            className="text-primary text-center text-[44px] leading-[50px]"
            style={[SERIF, ink ? { color: ink } : undefined]}
          >
            {slide.highlight}
          </PlainText>
        )}
        {slide.body && <Body text={slide.body} ink={ink} />}
        {slide.link && <SlideLink link={slide.link} ink={ink} />}
      </View>
    </View>
  );
}

function Body({ text, ink }: { text: string; ink: string | undefined }) {
  return (
    <PlainText
      className="text-muted-foreground max-w-[320px] text-center text-[17px] leading-[26px]"
      style={ink ? { color: ink } : undefined}
    >
      {text}
    </PlainText>
  );
}

function SlideLink({
  link,
  ink,
  accent = false,
}: {
  link: NonNullable<WelcomeSlide["link"]>;
  ink: string | undefined;
  accent?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      className="py-2"
      onPress={() => void WebBrowser.openBrowserAsync(link.url)}
    >
      <PlainText
        className={`text-sm underline ${accent ? "text-primary" : "text-muted-foreground"}`}
        style={ink ? { color: ink } : undefined}
      >
        {link.label}
      </PlainText>
    </Pressable>
  );
}

const PICTURE_HEIGHT = 260;

/** The slide's picture, or the built-in phone while there is none to show. */
function SlidePicture({ image }: { image: WelcomeSlide["image"] }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!image || failed === image.url) return <PhoneSketch />;
  const ratio = image.aspectRatio ?? 180 / PICTURE_HEIGHT;
  // Wide pictures are limited by the page, not the height.
  const height = Math.min(PICTURE_HEIGHT, 320 / ratio);
  return (
    <Image
      source={{ uri: image.url }}
      style={{ height, width: height * ratio, borderRadius: 24 }}
      resizeMode="contain"
      accessible
      accessibilityRole="image"
      accessibilityLabel={image.alt}
      accessibilityIgnoresInvertColors
      // Offline, or the file is gone.
      onError={() => setFailed(image.url)}
    />
  );
}

/** A phone with a list on it, drawn from views so it needs no upload. */
function PhoneSketch() {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="w-[180px] gap-2 rounded-3xl bg-[#F9FAFD] p-4 shadow-2xl"
      style={{ height: PICTURE_HEIGHT }}
    >
      <View className="h-1.5 w-12 rounded-full bg-[#B9BEC8]" />
      <View className="mt-1 h-3 w-32 rounded-full bg-[#101524]" />
      <View className="h-3 w-20 rounded-full bg-[#101524]" />
      <View className="mt-5 gap-3.5">
        {[true, true, false].map((done, i) => (
          <View key={i} className="flex-row items-center gap-2.5">
            <View
              className={`h-5 w-5 items-center justify-center rounded-r-full ${done ? "bg-brand" : "border border-[#B9BEC8]"}`}
            >
              {done && (
                <SymbolView
                  name={{ ios: "checkmark", android: "check" }}
                  tintColor="#FFFFFF"
                  size={11}
                  weight="bold"
                />
              )}
            </View>
            <View
              className={`h-2 rounded-full bg-[#C6CBD3] ${["w-24", "w-20", "w-16"][i]}`}
            />
          </View>
        ))}
      </View>
      <View className="bg-brand mt-auto h-7 rounded-lg" />
    </View>
  );
}
