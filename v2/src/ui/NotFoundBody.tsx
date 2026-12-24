'use client';
import { useTranslations } from 'next-intl';
import { buttonVariants } from './Button';
import { HomeLink } from './HomeLink';

/** The body of a Not found page inside the shell: the address that has nothing, and the way back to My day. */
export function NotFoundBody({ address }: { address: string }) {
  const t = useTranslations();
  return (
    <div data-state="not-found" className="flex flex-col gap-4 rounded-lg border border-border bg-raised p-5 shadow-1">
      <p className="text-base text-text">
        {t.rich('errors.notFound.body', {
          address: () => (
            <bdi>
              <span className="font-data">{address}</span>
            </bdi>
          ),
        })}
      </p>
      <div>
        <HomeLink className={buttonVariants({ variant: 'secondary', size: 'md' })} data-not-found-home>
          {t('errors.notFound.goMyDay')}
        </HomeLink>
      </div>
    </div>
  );
}
