import React from "react";
import { ArrowRight, CheckCircle2, Info } from "lucide-react";

function ActionBadge({ action }) {
  const cls =
    action === "INSERT"
      ? "badge-insert"
      : action === "UPDATE"
      ? "badge-update"
      : "badge-delete";
  return <span className={`badge ${cls}`}>{action}</span>;
}

function StatusBadge({ status }) {
  if (!status) return <span className="badge badge-neutral">NONE</span>;
  const map = {
    OPEN: "badge-open",
    BOOKED: "badge-booked",
    WITHDRAWN: "badge-withdrawn",
    CANCELLED: "badge-cancelled",
  };
  return <span className={`badge ${map[status] || "badge-neutral"}`}>{status}</span>;
}

export default function LineageTracer({ trace, loading, onSelectBooking, onSelectWorkshop }) {
  if (loading) {
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Record History</div>
            <h2 className="panel-title">Loading History…</h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="empty-note">Fetching provenance timeline from Oracle…</div>
        </div>
      </div>
    );
  }

  if (!trace) {
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Record History</div>
            <h2 className="panel-title">Select a Workshop or Booking</h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="empty-note">
            Click any workshop or booking row to see how it changed over time and why it is in its
            current state.
          </div>
        </div>
      </div>
    );
  }

  if (trace.kind === "workshop") {
    const d = trace.data;
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Workshop #{d.workshop_id}</div>
            <h2 className="panel-title">
              {d.live_workshop ? d.live_workshop.title : `Deleted Workshop #${d.workshop_id}`}
            </h2>
          </div>
          {d.is_deleted ? (
            <span className="badge badge-delete">DELETED</span>
          ) : (
            <StatusBadge status={d.live_workshop?.status} />
          )}
        </div>

        <div className="panel-body stack-gap">
          {d.cancel_event && (
            <div className="cause-summary">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>Why it was cancelled</strong>
                <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  Event #{d.cancel_event.event_id}
                </span>
              </div>
              <div style={{ marginTop: 4 }}>
                Reason: <strong>{d.cancel_event.new_reason}</strong>
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                By {d.cancel_event.changed_by}
              </div>

              {(d.cascaded_booking_events.length > 0 || d.untouched_live_bookings.length > 0) && (
                <div className="cause-children">
                  <div className="panel-sub">Bookings affected by this cancellation</div>
                  {d.cascaded_booking_events.map((ev) => (
                    <div
                      key={ev.event_id}
                      className="cause-row"
                      onClick={() => onSelectBooking(ev.workshop_id, ev.student_id)}
                    >
                      <span>
                        <strong>{ev.student_name || `Student #${ev.student_id}`}</strong>{" "}
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          (#{ev.student_id})
                        </span>
                      </span>
                      <span className="diff-pill">
                        <StatusBadge status={ev.old_status} />
                        <ArrowRight size={11} />
                        <StatusBadge status={ev.new_status} />
                      </span>
                    </div>
                  ))}

                  {d.untouched_live_bookings.map((b) => (
                    <div
                      key={b.student_id}
                      className="cause-row untouched"
                      onClick={() => onSelectBooking(b.workshop_id, b.student_id)}
                    >
                      <div>
                        <strong>{b.student_name}</strong>{" "}
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          (#{b.student_id})
                        </span>
                        <div style={{ fontSize: 11.5, color: "var(--ochre)" }}>
                          Left untouched (withdrew earlier)
                        </div>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <div className="panel-sub" style={{ marginBottom: 8 }}>
              Step-by-Step Timeline ({d.workshop_history.length} events)
            </div>
            <div className="timeline-list">
              {d.workshop_history.map((ev) => (
                <div key={ev.event_id} className="timeline-item">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      Event #{ev.event_id}
                    </span>
                    <ActionBadge action={ev.action_type} />
                  </div>
                  <div style={{ marginTop: 6, fontSize: 13 }}>
                    {ev.old_title !== ev.new_title && (
                      <div>
                        Title:{" "}
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_title || "—"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_title || "Deleted"}</span>
                        </span>
                      </div>
                    )}
                    <div>
                      Status:{" "}
                      <span className="diff-pill">
                        <StatusBadge status={ev.old_status} />
                        <ArrowRight size={11} />
                        <StatusBadge status={ev.new_status} />
                      </span>
                    </div>
                    {ev.new_reason && (
                      <div style={{ marginTop: 3 }}>
                        Reason: <strong>{ev.new_reason}</strong>
                      </div>
                    )}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 5 }}>
                    {ev.changed_by} · {ev.changed_at}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Booking Timeline View
  const b = trace.data;
  const studentLabel = b.booking_history[0]?.student_name || `Student #${b.student_id}`;
  return (
    <div className="panel tracer-sticky">
      <div className="panel-header">
        <div>
          <div className="panel-sub">
            Booking · Workshop #{b.workshop_id} / Student #{b.student_id}
          </div>
          <h2 className="panel-title">{studentLabel}&apos;s Booking History</h2>
        </div>
        {b.is_deleted ? (
          <span className="badge badge-delete">DELETED</span>
        ) : (
          <StatusBadge status={b.live_booking?.status} />
        )}
      </div>

      <div className="panel-body stack-gap">
        {b.cause_event ? (
          <div className="cause-summary">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>Why this booking was cancelled</strong>
              <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                cause_id = #{b.cause_event.event_id}
              </span>
            </div>
            <div style={{ marginTop: 5 }}>
              Workshop <strong>{b.cause_event.new_title}</strong> was cancelled because:{" "}
              <strong>{b.cause_event.new_reason}</strong>.
            </div>
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSelectWorkshop(b.workshop_id)}
              >
                Inspect Workshop #{b.workshop_id} Cascade
              </button>
            </div>
          </div>
        ) : (
          <div className="timeline-item" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {b.live_booking?.status === "WITHDRAWN" ? (
              <>
                <Info size={16} color="var(--ochre)" />
                <span>Withdrew directly by student (unaffected by workshop cancellations).</span>
              </>
            ) : b.is_deleted ? (
              <>
                <Info size={16} color="var(--crimson)" />
                <span>Booking row was deleted, but its full audit history remains below.</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={16} color="var(--emerald)" />
                <span>Booking is currently active.</span>
              </>
            )}
          </div>
        )}

        <div>
          <div className="panel-sub" style={{ marginBottom: 8 }}>
            Step-by-Step Timeline ({b.booking_history.length} events)
          </div>
          <div className="timeline-list">
            {b.booking_history.map((ev) => (
              <div key={ev.event_id} className="timeline-item">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    Event #{ev.event_id}
                  </span>
                  <ActionBadge action={ev.action_type} />
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className="diff-pill">
                    <StatusBadge status={ev.old_status} />
                    <ArrowRight size={11} />
                    <StatusBadge status={ev.new_status} />
                  </span>
                  {ev.new_cause_id && (
                    <span className="mono" style={{ marginLeft: 8, fontSize: 11.5, color: "var(--crimson)" }}>
                      cause_id=#{ev.new_cause_id}
                    </span>
                  )}
                </div>
                <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 5 }}>
                  {ev.changed_by} · {ev.changed_at}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
