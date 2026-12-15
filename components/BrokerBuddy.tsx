/**
 * Broker Buddy, the internal mascot. Staff-facing screens only: never in the
 * industry report PDF or anything a client sees.
 * The animated loop falls back to the still icon for prefers-reduced-motion.
 */
export function BrokerBuddy({
  size = 40,
  animated = false,
  label,
  className,
}: {
  size?: number;
  animated?: boolean;
  /** Accessible name. Leave empty when the buddy is decoration next to text. */
  label?: string;
  className?: string;
}) {
  const still = size > 128 ? "/broker-buddy/icon-512.png" : "/broker-buddy/icon-128.png";
  const cls = `buddy${className ? ` ${className}` : ""}`;
  const img = (
    <img
      src={animated ? "/broker-buddy/robot-loop-256.gif" : still}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      className={cls}
      decoding="async"
    />
  );
  if (!animated) return img;
  return (
    <picture>
      <source srcSet={still} media="(prefers-reduced-motion: reduce)" />
      {img}
    </picture>
  );
}
