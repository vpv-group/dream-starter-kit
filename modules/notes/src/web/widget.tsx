"use client";

import { Card, CardDescription, CardHeader, CardTitle } from "@acme/ui/card";

import { useItems } from "../index";

export function NotesWidget() {
  const items = useItems();
  return (
    <Card>
      <CardHeader>
        <CardDescription>Notes</CardDescription>
        <CardTitle className="text-xl">
          {items.data?.length ?? 0} item(s)
        </CardTitle>
      </CardHeader>
    </Card>
  );
}
