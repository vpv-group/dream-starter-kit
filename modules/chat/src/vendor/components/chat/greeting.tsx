"use client";

import { motion } from "motion/react";

import { DEFAULT_WELCOME } from "../../../welcome";
import { useChatConfig } from "./paywall-notice";

// KIT ADDITION (see VENDOR.md): the title and text come from Modules → AI
// Chat → Settings → Welcome (GET /config). Nothing is drawn until the config
// has loaded, so the default never flashes before a site's own words.
export const Greeting = () => {
  const { data, error } = useChatConfig();
  if (!data && !error) return <div className="px-4" key="overview" />;
  const welcome = data?.welcome ?? DEFAULT_WELCOME;
  return (
    <div className="flex flex-col items-center px-4" key="overview">
      <motion.div
        animate={{ opacity: 1, y: 0 }}
        className="text-foreground text-center text-2xl font-semibold tracking-tight md:text-3xl"
        data-testid="chat-welcome-title"
        initial={{ opacity: 0, y: 10 }}
        transition={{ delay: 0.35, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        {welcome.title}
      </motion.div>
      {welcome.text ? (
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          className="text-muted-foreground/80 mt-3 text-center text-sm"
          initial={{ opacity: 0, y: 10 }}
          transition={{ delay: 0.5, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          {welcome.text}
        </motion.div>
      ) : null}
    </div>
  );
};
