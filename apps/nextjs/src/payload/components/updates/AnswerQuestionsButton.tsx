"use client";

import { Button, Drawer, useModal } from "@payloadcms/ui";

import type { UpdateQuestions as Questions } from "@acme/mod-kit";
import { openAdminAssistant } from "@acme/mod-kit/admin";

import { announcedReady } from "../assistant/events";
import { UpdateQuestions } from "./UpdateQuestions";

/**
 * "Answer questions": opens Claude's questions in the assistant dock beside
 * /admin, where the owner can also ask the assistant about them first. A
 * site without the assistant (AI Chat not installed) gets them in a drawer.
 */
export function AnswerQuestionsButton({
  pr,
  title,
  url,
  questions,
}: {
  pr: number;
  title: string;
  url: string;
  questions: Questions;
}) {
  const { openModal, closeModal } = useModal();
  const slug = `kit-update-questions-${pr}`;
  return (
    <>
      <Button
        margin={false}
        onClick={() => {
          if (announcedReady()) {
            openAdminAssistant({
              updateQuestions: { pr, title, url, questions },
            });
          } else {
            openModal(slug);
          }
        }}
        size="small"
      >
        Answer questions
      </Button>
      <Drawer slug={slug} title="Claude's questions">
        <UpdateQuestions
          onDone={() => closeModal(slug)}
          pr={pr}
          questions={questions}
          title={title}
          url={url}
        />
      </Drawer>
    </>
  );
}
