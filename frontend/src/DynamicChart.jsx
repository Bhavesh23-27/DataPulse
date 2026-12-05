import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from "recharts";
import { CHART_PALETTE, formatCompactAxis, formatMetricValue, formatNumber } from "./analyticsHelpers";

const TOOLTIP_STYLE = {
    backgroundColor: "var(--aurora-surface-raised, #ffffff)",
    border: "1px solid var(--aurora-line, #e8e0d5)",
    borderRadius: 12,
    boxShadow: "var(--aurora-shadow, 0 12px 30px rgba(24,35,64,.12))",
    color: "var(--aurora-ink, #29243a)",
    fontSize: 12
};

export default function DynamicChart({
    type = "line",
    data = [],
    xKey = "date",
    yKey = "value",
    metricName = "",
    valueLabel = "Value",
    isCount = false,
    color = "#7454d6",
    usePalette = false,
    height = 270
}) {
    if (!data || data.length === 0) {
        return null;
    }

    const formatVal = (val) =>
        isCount ? formatNumber(val, 0) : formatMetricValue(val, metricName);

    const formatAxisY = (val) =>
        isCount ? formatCompactAxis(val, "count") : formatCompactAxis(val, metricName);

    const formatAxisX = (val) => {
        const str = String(val || "");
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str.slice(5);
        if (str.length > 14) return `${str.slice(0, 12)}…`;
        return str;
    };

    if (type === "pie") {
        const pieData = data.slice(0, 8);
        return (
            <div style={{ width: "100%", height }}>
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie
                            data={pieData}
                            dataKey={yKey}
                            nameKey={xKey}
                            cx="50%"
                            cy="47%"
                            innerRadius="52%"
                            outerRadius="80%"
                            paddingAngle={3}
                            stroke="var(--aurora-surface, #ffffff)"
                            strokeWidth={2}
                        >
                            {pieData.map((entry, idx) => (
                                <Cell
                                    key={entry[xKey] || idx}
                                    fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                                />
                            ))}
                        </Pie>
                        <Tooltip
                            contentStyle={TOOLTIP_STYLE}
                            itemStyle={{ color: "var(--aurora-ink, #29243a)" }}
                            formatter={(val) => [formatVal(val), valueLabel]}
                        />
                        <Legend
                            verticalAlign="bottom"
                            iconType="circle"
                            iconSize={8}
                            wrapperStyle={{ fontSize: 11, color: "var(--aurora-muted, #827b8d)" }}
                        />
                    </PieChart>
                </ResponsiveContainer>
            </div>
        );
    }

    if (type === "area") {
        const gradientId = `dpArea-${xKey}-${yKey}`.replace(/[^a-zA-Z0-9_-]/g, "_");
        return (
            <div style={{ width: "100%", height }}>
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={color} stopOpacity={0.34} />
                                <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid stroke="var(--aurora-line, #e8e0d5)" strokeDasharray="4 5" vertical={false} />
                        <XAxis
                            dataKey={xKey}
                            tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={formatAxisX}
                        />
                        <YAxis
                            tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={formatAxisY}
                            allowDecimals={!isCount}
                            width={52}
                        />
                        <Tooltip
                            contentStyle={TOOLTIP_STYLE}
                            itemStyle={{ color: "var(--aurora-ink, #29243a)" }}
                            formatter={(val) => [formatVal(val), valueLabel]}
                        />
                        <Area
                            type="monotone"
                            dataKey={yKey}
                            stroke={color}
                            strokeWidth={2.5}
                            fill={`url(#${gradientId})`}
                            activeDot={{ r: 5, fill: color, stroke: "var(--aurora-surface, #fff)", strokeWidth: 2 }}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        );
    }

    if (type === "bar") {
        return (
            <div style={{ width: "100%", height }}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 12, right: 10, left: 0, bottom: 4 }}>
                        <CartesianGrid stroke="var(--aurora-line, #e8e0d5)" strokeDasharray="4 5" vertical={false} />
                        <XAxis
                            dataKey={xKey}
                            tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={formatAxisX}
                        />
                        <YAxis
                            tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={formatAxisY}
                            allowDecimals={!isCount}
                            width={52}
                        />
                        <Tooltip
                            contentStyle={TOOLTIP_STYLE}
                            itemStyle={{ color: "var(--aurora-ink, #29243a)" }}
                            formatter={(val) => [formatVal(val), valueLabel]}
                        />
                        <Bar dataKey={yKey} radius={[7, 7, 0, 0]} maxBarSize={54}>
                            {data.map((entry, idx) => (
                                <Cell
                                    key={entry[xKey] || idx}
                                    fill={usePalette ? CHART_PALETTE[idx % CHART_PALETTE.length] : color}
                                />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        );
    }

    return (
        <div style={{ width: "100%", height }}>
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="var(--aurora-line, #e8e0d5)" strokeDasharray="4 5" vertical={false} />
                    <XAxis
                        dataKey={xKey}
                        tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={formatAxisX}
                    />
                    <YAxis
                        tick={{ fontSize: 11, fill: "var(--aurora-muted, #827b8d)" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={formatAxisY}
                        allowDecimals={!isCount}
                        width={52}
                    />
                    <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        itemStyle={{ color: "var(--aurora-ink, #29243a)" }}
                        formatter={(val) => [formatVal(val), valueLabel]}
                    />
                    <Line
                        type="monotone"
                        dataKey={yKey}
                        stroke={color}
                        strokeWidth={3}
                        dot={data.length <= 24 ? { r: 3.5, fill: color } : false}
                        activeDot={{ r: 6, fill: color, stroke: "var(--aurora-surface, #fff)", strokeWidth: 2.5 }}
                    />
                </LineChart>
            </ResponsiveContainer>
        </div>
    );
}
