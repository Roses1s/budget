import { type FleetTierStatus } from '@budget/shared';

export function FleetTiersBar({
  tiers,
  tone,
}: {
  tiers: readonly FleetTierStatus[];
  tone: 'accent' | 'expense';
}) {
  if (tiers.length === 0) return null;
  const activeColor = tone === 'accent' ? 'bg-accent' : 'bg-expense';

  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-bg/70 px-2.5 py-2"
      aria-label="Состав оставшегося флота"
    >
      {tiers.map((tier) => (
        <div key={tier.length} className="flex items-center gap-1.5">
          {Array.from({ length: tier.total }, (_, idx) => {
            const isAlive = idx < tier.alive;
            return (
              <div
                key={idx}
                className={`flex items-center gap-[1px] ${isAlive ? 'opacity-100' : 'opacity-25'}`}
                title={`${tier.length}-палубный: ${isAlive ? 'в строю' : 'потоплен'}`}
              >
                {Array.from({ length: tier.length }, (__, seg) => (
                  <span
                    key={seg}
                    className={`block h-2 w-2 rounded-[2px] ${
                      isAlive ? activeColor : 'bg-text-muted'
                    }`}
                  />
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
