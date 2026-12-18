import { Link } from 'react-router-dom';
import { Button, Card } from '../components/ui';

export function NotFoundPage() {
  return (
    <Card className="mx-auto max-w-lg text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-forest-700">
        404
      </p>
      <h1 className="mt-1 text-lg font-semibold text-ink-primary sm:text-xl">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        The page you requested does not exist on this route.
      </p>
      <div className="mt-5 flex justify-center">
        <Link to="/">
          <Button variant="primary">Back to Dashboard</Button>
        </Link>
      </div>
    </Card>
  );
}
