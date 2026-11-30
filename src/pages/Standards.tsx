import { useStore } from '../data/store';
import { Card, PageHeader, Pill, ReadinessPill, RentalPill } from '../components/ui';
import { exceptionStatusMeta, exceptionTypeMeta, readinessMeta, readinessOrder, rentalStatusOrder } from '../lib/meta';

export function Standards() {
  const { state } = useStore();
  return (
    <>
      <PageHeader title="Data Standards" meta="Enterprise definitions every branch, shop and dispatcher works from." />

      <Card title="Readiness states" flush>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 230 }}>State</th>
              <th>Definition</th>
              <th>Commitment rule</th>
            </tr>
          </thead>
          <tbody>
            {readinessOrder.map((r) => (
              <tr key={r}>
                <td>
                  <ReadinessPill value={r} />
                </td>
                <td>{readinessMeta[r].rule}</td>
                <td className="muted">{readinessMeta[r].commit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid-2">
        <Card title="Rental status" flush>
          <table className="table compact">
            <tbody>
              {rentalStatusOrder.map((s) => (
                <tr key={s}>
                  <td style={{ width: 130 }}>
                    <RentalPill value={s} />
                  </td>
                  <td className="muted">
                    {
                      {
                        available: 'On a branch yard and not committed.',
                        reserved: 'Committed to an upcoming rental.',
                        on_rent: 'Checked out to a customer.',
                        in_transit: 'Moving between branches or to/from a jobsite.',
                        in_shop: 'With maintenance for repair or inspection.',
                      }[s]
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Exception types" flush>
          <table className="table compact">
            <tbody>
              {Object.entries(exceptionTypeMeta).map(([k, m]) => (
                <tr key={k}>
                  <td className="nowrap strong" style={{ width: 190 }}>
                    {m.label}
                  </td>
                  <td className="muted">{m.desc}</td>
                </tr>
              ))}
              <tr>
                <td className="strong">Workflow</td>
                <td>
                  <span className="flow">
                    {Object.values(exceptionStatusMeta).map((m) => (
                      <Pill key={m.label} tone={m.tone}>
                        {m.label}
                      </Pill>
                    ))}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Branch identifiers" flush>
          <table className="table compact">
            <thead>
              <tr>
                <th>Code</th>
                <th>Branch</th>
                <th>Region</th>
                <th>Phone</th>
              </tr>
            </thead>
            <tbody>
              {state.branches.map((b) => (
                <tr key={b.id}>
                  <td className="mono strong">{b.code}</td>
                  <td>{b.name}</td>
                  <td>{b.region}</td>
                  <td className="muted">{b.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Equipment categories" flush>
          <table className="table compact">
            <thead>
              <tr>
                <th>Category</th>
                <th>Prefix</th>
                <th>Types</th>
              </tr>
            </thead>
            <tbody>
              {state.categories.map((c) => (
                <tr key={c.id}>
                  <td className="strong nowrap">{c.name}</td>
                  <td className="mono">{c.id.slice(2).toUpperCase()}</td>
                  <td className="muted">{c.types.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
