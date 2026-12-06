import { Button } from "@/components/ui/button";

/**
 * What a page shows when its query failed, instead of the empty state.
 *
 * "Aucun workflow" and "l'API a refusé de répondre" are two different facts, and
 * a page that renders the first when the second is true is lying — the user may
 * then create a duplicate, or conclude their data is gone (#129).
 */
export function QueryError({
  what,
  onRetry,
}: {
  what: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border border-brick/40 bg-brick/10 px-5 py-6"
    >
      <p className="text-sm font-medium text-paper">
        {what} n&apos;ont pas pu être chargés.
      </p>
      <p className="mt-1 max-w-xl text-xs text-faint">
        L&apos;API n&apos;a pas répondu. Ce n&apos;est pas une liste vide :
        vérifiez que le serveur tourne, puis réessayez.
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  );
}
