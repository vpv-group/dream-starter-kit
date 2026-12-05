"use client";

import { useMemo } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@acme/ui/chart";

import { noteEffectiveStatus, STATUS_OPTIONS } from "./helpers";
import type { NotesViewContext } from "./types";

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

export function ChartView({ filteredNotes, config }: NotesViewContext) {
  const chartType = config.chartType ?? "bar";

  const data = useMemo(() => {
    const counts = new Map<string, number>();
    for (const opt of STATUS_OPTIONS) counts.set(opt.value, 0);
    for (const note of filteredNotes) {
      const key = noteEffectiveStatus(note);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return STATUS_OPTIONS.map((opt, i) => ({
      key: opt.value,
      label: opt.label,
      count: counts.get(opt.value) ?? 0,
      fill: CHART_COLORS[i % CHART_COLORS.length],
    })).filter((row) => row.count > 0);
  }, [filteredNotes]);

  const chartConfig = useMemo(() => {
    const cfg: Record<string, { label: string; color?: string }> = {};
    for (const row of data) {
      cfg[row.key] = { label: row.label, color: row.fill };
    }
    return cfg;
  }, [data]);

  if (data.length === 0) {
    return (
      <p className="text-muted-foreground py-12 text-center text-sm">
        Add notes with statuses to see a chart.
      </p>
    );
  }

  if (chartType === "pie") {
    return (
      <ChartContainer config={chartConfig} className="mx-auto max-w-lg">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          <Pie
            data={data}
            dataKey="count"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={48}
            outerRadius={80}
          >
            {data.map((entry) => (
              <Cell key={entry.key} fill={entry.fill} />
            ))}
          </Pie>
        </PieChart>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer config={chartConfig} className="max-h-80">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          interval={0}
          angle={-20}
          textAnchor="end"
          height={56}
        />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="count" radius={4}>
          {data.map((entry) => (
            <Cell key={entry.key} fill={entry.fill} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}