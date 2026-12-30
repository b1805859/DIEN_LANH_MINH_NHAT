'use client';

import { useQuery } from '@tanstack/react-query';
import { Table2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { apiClient } from '@/lib/api/client';
import styles from './dashboard-trends.module.css';

type Point = { date: string; consultations?: number; bookings: number; pageViews: number | null };
export type TrendData = {
  days: number;
  timeZone: string;
  from: string;
  to: string;
  trackingStartedAt: string | null;
  points: Point[];
};
const number = new Intl.NumberFormat('vi-VN');
const dateLabel = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

const metrics = [
  { key: 'bookings', label: 'Yêu cầu tư vấn' },
  { key: 'pageViews', label: 'Lượt xem website' },
] as const;

export function DashboardTrends() {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<'bookings' | 'pageViews'>('bookings');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['admin-trends', days],
    queryFn: async ({ signal }) =>
      (await apiClient.get<TrendData>('/admin/analytics/trends', { params: { days }, signal }))
        .data,
    staleTime: 60_000,
    retry: 1,
  });
  return (
    <section className={styles.section} aria-labelledby="admin-trends-title">
      <div className={styles.heading}>
        <h2 id="admin-trends-title">Xu hướng hoạt động</h2>
        <div className={styles.periods} role="group" aria-label="Khoảng thời gian thống kê">
          {[7, 30, 90].map((period) => (
            <button
              type="button"
              key={period}
              aria-pressed={days === period}
              onClick={() => setDays(period)}
            >
              {period} ngày
            </button>
          ))}
        </div>
      </div>
      {isPending ? (
        <p className={styles.message} role="status">
          Đang tải biểu đồ…
        </p>
      ) : isError || !data ? (
        <div className={styles.message} role="alert">
          Không tải được biểu đồ.{' '}
          <button type="button" onClick={() => refetch()}>
            Thử lại
          </button>
        </div>
      ) : !data.points.length ? (
        <p className={styles.message}>Chưa có dữ liệu trong giai đoạn này.</p>
      ) : (
        <>
          <div className={styles.metrics} role="group" aria-label="Chỉ số trên biểu đồ">
            {metrics.map(({ key, label }) => {
              const values = data.points.map((p) => p[key]).filter((v): v is number => v !== null);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={metric === key}
                  onClick={() => setMetric(key)}
                >
                  {label}
                  <strong>
                    {values.length ? number.format(values.reduce((sum, v) => sum + v, 0)) : '—'}
                  </strong>
                </button>
              );
            })}
          </div>
          <TrendLine
            key={days}
            title={metric === 'bookings' ? 'Yêu cầu tư vấn' : 'Lượt xem website'}
            metric={metric}
            points={data.points}
          />
          <details className={styles.tableDetails}>
            <summary>
              <Table2 size={15} />
              Bảng số liệu theo ngày
            </summary>
            <p className={styles.note}>
              Yêu cầu tính theo ngày khách gửi biểu mẫu hoặc liên hệ qua trợ lý AI. Lượt xem chỉ
              tính trên các trang công khai.{' '}
              {data.trackingStartedAt
                ? `Bắt đầu ghi nhận lượt xem từ ${dateLabel(data.trackingStartedAt)}/${data.trackingStartedAt.slice(0, 4)}.`
                : 'Chưa ghi nhận lượt xem.'}
            </p>
            <div className={styles.tableScroll}>
              <table>
                <caption>Số liệu xu hướng {days} ngày (giờ Việt Nam)</caption>
                <thead>
                  <tr>
                    <th scope="col">Ngày</th>
                    <th scope="col">Yêu cầu tư vấn</th>
                    <th scope="col">Lượt xem website</th>
                  </tr>
                </thead>
                <tbody>
                  {data.points.map((point) => (
                    <tr key={point.date}>
                      <th scope="row">
                        {dateLabel(point.date)}/{point.date.slice(0, 4)}
                      </th>
                      <td>{number.format(point.bookings)}</td>
                      <td>
                        {point.pageViews === null
                          ? 'Chưa ghi nhận'
                          : number.format(point.pageViews)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function TrendLine({
  title,
  metric,
  points,
}: {
  title: string;
  metric: 'bookings' | 'pageViews';
  points: Point[];
}) {
  const gradient = useId();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);
  const [active, setActive] = useState(points.length - 1);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, entry.contentRect.width)),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const values = points.map((point) => point[metric]);
  const measured = values.filter((value): value is number => value !== null);
  const total = measured.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(1, ...measured);
  const magnitude = 10 ** Math.floor(Math.log10(peak / 4));
  const step = Math.max(
    1,
    [1, 2, 5, 10].find((factor) => factor * magnitude >= peak / 4)! * magnitude,
  );
  const max = Math.ceil(peak / step) * step;
  const left = Math.max(25, number.format(max).length * 7 + 10),
    right = width - 12,
    top = 14,
    bottom = 172;
  const x = (index: number) => left + (index / Math.max(1, points.length - 1)) * (right - left);
  const y = (value: number) => bottom - (value / max) * (bottom - top);
  const segments: { start: number; points: string[] }[] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    if (index === 0 || values[index - 1] === null) segments.push({ start: index, points: [] });
    segments[segments.length - 1].points.push(`${x(index)},${y(value)}`);
  });
  const selected = points[Math.max(0, Math.min(points.length - 1, active))];
  const tickCount = Math.min(5, max / step + 1);
  const ticks = Array.from({ length: tickCount }, (_, index) =>
    Math.round((index * max) / Math.max(1, tickCount - 1)),
  );
  const labelCount = Math.min(points.length, Math.max(3, Math.min(7, Math.floor(width / 70))));
  const labelIndices = Array.from({ length: labelCount }, (_, i) =>
    Math.round((i * (points.length - 1)) / Math.max(labelCount - 1, 1)),
  );
  function selectPoint(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = (((event.clientX - rect.left) * width) / rect.width - left) / (right - left);
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(fraction * (points.length - 1)))));
  }
  return (
    <div>
      <div
        ref={container}
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={`Biểu đồ đường ${title.toLowerCase()}. Dùng phím mũi tên trái và phải để xem từng ngày.`}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          setActive((index) =>
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? points.length - 1
                : Math.max(
                    0,
                    Math.min(points.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)),
                  ),
          );
        }}
        onPointerMove={selectPoint}
        onPointerDown={selectPoint}
      >
        <svg viewBox={`0 0 ${width} 204`} width="100%" height="204" aria-hidden="true">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--line-color)" stopOpacity=".22" />
              <stop offset="100%" stopColor="var(--line-color)" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line className={styles.gridLine} x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
              <text className={styles.axisLabel} x={left - 8} y={y(tick) + 4} textAnchor="end">
                {number.format(tick)}
              </text>
            </g>
          ))}
          {labelIndices.map((index) => (
            <text
              key={index}
              className={styles.axisLabel}
              x={x(index)}
              y="197"
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
            >
              {dateLabel(points[index].date)}
            </text>
          ))}
          {segments.map(({ start, points: segment }, index) => (
            <g key={index}>
              <polygon
                fill={`url(#${gradient})`}
                points={`${x(start)},${bottom} ${segment.join(' ')} ${x(start + segment.length - 1)},${bottom}`}
              />
              <polyline className={styles.line} points={segment.join(' ')} />
            </g>
          ))}
          {values.map((value, index) =>
            value !== null && (points.length <= 7 || index === active || measured.length === 1) ? (
              <circle
                key={index}
                className={styles.point}
                cx={x(index)}
                cy={y(value)}
                r={index === active ? 4.5 : 2.5}
              />
            ) : null,
          )}
          {selected && selected[metric] !== null && (
            <line className={styles.cursor} x1={x(active)} x2={x(active)} y1={top} y2={bottom} />
          )}
        </svg>
        {!measured.length && <span className={styles.noData}>Chưa ghi nhận lượt xem</span>}
      </div>
      <p className={styles.readout} aria-live="polite">
        {measured.length > 0 &&
          (total === 0
            ? 'Chưa có lượt nào trong kỳ'
            : `${dateLabel(selected.date)} · ${selected[metric] === null ? 'Chưa ghi nhận' : number.format(selected[metric]) + ' lượt'}`)}
      </p>
    </div>
  );
}
