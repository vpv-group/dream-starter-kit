"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Card, CardHeader, CardTitle } from "@acme/ui/card";
import { Input } from "@acme/ui/input";

import { useCreateItem, useItems } from "../index";

export function NotesPage() {
  const items = useItems();
  const createItem = useCreateItem();
  const [title, setTitle] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void createItem.mutateAsync(title.trim()).then(() => setTitle(""));
        }}
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New item…"
        />
        <Button type="submit" disabled={createItem.isPending}>
          Add
        </Button>
      </form>
      <ul className="grid gap-2">
        {items.data?.map((item) => (
          <li key={item.id}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
