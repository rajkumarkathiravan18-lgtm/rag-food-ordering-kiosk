import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote } from '../../components/ui/States';
import { useImportCsv } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';

export const CSV_HEADER = 'category,name,description,price,mrp,is_veg,serves,drinks,sides,desserts,spice_level,kcal,protein_g,tag';

export function MenuImportPage() {
  const id = useStoreId();
  const imp = useImportCsv(id);
  const [file, setFile] = useState<File | null>(null);
  const submit = (e: FormEvent) => { e.preventDefault(); if (file) imp.mutate(file); };
  return (
    <PageWrapper title="Import menu" subtitle="Upload a CSV. Missing categories are created for you.">
      <GlassCard hover={false} className="grid max-w-2xl gap-4">
        <div className="grid gap-1">
          <span className="eyebrow">Header row</span>
          <code className="num break-all rounded-lg bg-sunk px-3 py-2 text-xs">{CSV_HEADER}</code>
          <span className="hint">is_veg: true/false · spice_level: 0–2 · mrp and tag may be empty.</span>
          <span className="hint">Optional extra columns: <code className="num">ingredients</code> and <code className="num">allergens</code> (separate several with <code className="num">;</code>, e.g. <code className="num">milk;gluten;onion_garlic</code>). Allowed allergens: milk, egg, gluten, nuts, peanuts, soy, sesame, mustard, onion_garlic.</span>
        </div>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="field">
            <span>CSV file</span>
            <input className="input py-2" type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex gap-2">
            <GradientButton type="submit" disabled={!file || imp.isPending}>{imp.isPending ? 'Importing…' : 'Import'}</GradientButton>
            <Link className="btn ghost" to={`/stores/${id}/menu`}>Back to menu</Link>
          </div>
        </form>
        {imp.isError && <ErrorNote error={imp.error} />}
        {imp.data && (
          <div className="grid gap-2" role="status">
            <p className="font-bold text-leaf">{`Created ${imp.data.created} items.`}</p>
            {imp.data.errors.length > 0 && (
              <ul className="warn m-0 list-none">
                {imp.data.errors.map((er) => <li key={er.row}>{`Row ${er.row}: ${er.message}`}</li>)}
              </ul>
            )}
          </div>
        )}
      </GlassCard>
    </PageWrapper>
  );
}
