"use client";

import { useState } from "react";
import { Button, toast } from "@payloadcms/ui";

import type { UpdateQuestions as Questions } from "@acme/mod-kit";

import { markUpdatesStarted, postOp } from "./updates-status";

import "./updates.css";

/**
 * Claude's questions about an update PR, one at a time, the way Claude Code
 * asks them: a short header, the options with what each means, and "Other"
 * to type an answer. Submitting posts the answers to the PR and Claude
 * carries on (module-ops.yml → finish). Shown in the assistant dock, or in
 * a drawer when the site has no assistant.
 */
export function UpdateQuestions({
  pr,
  title,
  url,
  questions,
  onDone,
}: {
  pr: number;
  title: string;
  url: string;
  questions: Questions;
  onDone?: () => void;
}) {
  const list = questions.questions;
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string[][]>(() => list.map(() => []));
  const [other, setOther] = useState<string[]>(() => list.map(() => ""));
  const [sending, setSending] = useState(false);
  const q = list[step];
  if (!q) return null;

  const OTHER = "__other__";
  const answerFor = (i: number) => {
    const labels = (picked[i] ?? []).filter((l) => l !== OTHER);
    const typed = (picked[i] ?? []).includes(OTHER) ? other[i]?.trim() : "";
    return [...labels, ...(typed ? [typed] : [])].join(", ");
  };
  const answered = (i: number) => answerFor(i).length > 0;

  const toggle = (label: string) =>
    setPicked((prev) =>
      prev.map((sel, i) => {
        if (i !== step) return sel;
        if (!q.multiSelect) return [label];
        return sel.includes(label)
          ? sel.filter((l) => l !== label)
          : [...sel, label];
      }),
    );

  const submit = async () => {
    setSending(true);
    try {
      await postOp({
        op: "finish",
        pr,
        answers: {
          id: questions.id,
          answers: list.map((x, i) => ({
            question: x.question,
            answer: answerFor(i),
          })),
        },
      });
      markUpdatesStarted();
      toast.success("Thanks. Claude is finishing the update.");
      onDone?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const last = step === list.length - 1;
  const name = `kit-uq-${questions.id}-${step}`;
  return (
    <section className="kit-uq card" aria-label="Claude's questions">
      <p className="kit-uq__context">
        Claude has{" "}
        {list.length === 1 ? "a question" : `${list.length} questions`} about{" "}
        <a href={url} target="_blank" rel="noreferrer">
          {title}
        </a>
      </p>
      <div className="kit-uq__head">
        <span className="kit-uq__chip">{q.header}</span>
        {list.length > 1 ? (
          <span className="kit-uq__count">
            {step + 1} of {list.length}
          </span>
        ) : null}
      </div>
      <fieldset className="kit-uq__question">
        <legend>{q.question}</legend>
        {q.options.map((o) => (
          <label className="kit-uq__option" key={o.label}>
            <input
              checked={(picked[step] ?? []).includes(o.label)}
              name={name}
              onChange={() => toggle(o.label)}
              type={q.multiSelect ? "checkbox" : "radio"}
            />
            <span>
              <strong>{o.label}</strong>
              {o.description ? <span>{o.description}</span> : null}
            </span>
          </label>
        ))}
        <label className="kit-uq__option">
          <input
            checked={(picked[step] ?? []).includes(OTHER)}
            name={name}
            onChange={() => toggle(OTHER)}
            type={q.multiSelect ? "checkbox" : "radio"}
          />
          <span>
            <strong>Other</strong>
            <input
              aria-label="Type your answer"
              className="kit-uq__other"
              onChange={(e) => {
                const value = e.target.value;
                setOther((prev) =>
                  prev.map((v, i) => (i === step ? value : v)),
                );
                if (value && !(picked[step] ?? []).includes(OTHER))
                  toggle(OTHER);
              }}
              placeholder="Type your answer"
              type="text"
              value={other[step] ?? ""}
            />
          </span>
        </label>
      </fieldset>
      <div className="kit-uq__actions">
        {step > 0 ? (
          <Button
            buttonStyle="secondary"
            margin={false}
            onClick={() => setStep(step - 1)}
            size="small"
          >
            Back
          </Button>
        ) : null}
        {last ? (
          <Button
            disabled={sending || !list.every((_, i) => answered(i))}
            margin={false}
            onClick={() => void submit()}
            size="small"
          >
            {sending ? "Sending…" : "Submit answers"}
          </Button>
        ) : (
          <Button
            disabled={!answered(step)}
            margin={false}
            onClick={() => setStep(step + 1)}
            size="small"
          >
            Next
          </Button>
        )}
      </div>
    </section>
  );
}
