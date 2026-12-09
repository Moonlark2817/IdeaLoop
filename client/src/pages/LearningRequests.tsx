import { useEffect, useState } from 'react';
import { request } from '../api';

interface LearningRequest {
  id: number;
  learner_id: number;
  creator_id: number;
  skill_id: number;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined';
  learner_username?: string;
  creator_username?: string;
  skill_name: string;
  created_at: string | null;
}

export default function LearningRequests() {
  const [incoming, setIncoming] = useState<LearningRequest[]>([]);
  const [outgoing, setOutgoing] = useState<LearningRequest[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  async function loadRequests() {
    setLoading(true);
    setError('');

    try {
      const [received, sent] = await Promise.all([
        request<{ requests: LearningRequest[] }>('/learning-requests/incoming'),
        request<{ requests: LearningRequest[] }>('/learning-requests/outgoing'),
      ]);

      setIncoming(received.requests);
      setOutgoing(sent.requests);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load requests.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function updateRequest(
    id: number,
    status: 'accepted' | 'declined'
  ) {
    if (updatingId !== null || loading) return;

    setUpdatingId(id);
    setError('');

    try {
      await request(`/learning-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });

      setIncoming(current =>
        current.map(item =>
          item.id === id ? { ...item, status } : item
        )
      );

      await loadRequests();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update request.'
      );
    } finally {
      setUpdatingId(null);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, []);

  if (loading) {
    return (
      <main className="page-container" role="status">
        Loading requests...
      </main>
    );
  }

  return (
    <main className="page-container">
      <h1>Learning Requests</h1>

      <p>
        Manage requests from people interested in learning your skills.
      </p>

      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}

      <section>
        <h2>Incoming Requests</h2>

        {incoming.length === 0 ? (
          <p>You have no incoming learning requests.</p>
        ) : (
          incoming.map((item) => (
            <article className="details-card" key={item.id}>
              <h3>
                {item.learner_username} wants to learn {item.skill_name}
              </h3>

              <p>{item.message || 'No message provided.'}</p>
              <p>Status: {item.status}</p>

              {item.status === 'pending' && (
                <div className="details-actions">
                  <button
                    className="primary-button"
                    disabled={updatingId !== null}
                    onClick={() => updateRequest(item.id, 'accepted')}
                  >
                    Accept
                  </button>

                  <button
                    className="danger-button"
                    disabled={updatingId !== null}
                    onClick={() => updateRequest(item.id, 'declined')}
                  >
                    Decline
                  </button>

                  {updatingId === item.id && (
                    <p role="status">Updating request...</p>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </section>

      <section>
        <h2>Outgoing Requests</h2>

        {outgoing.length === 0 ? (
          <p>You have not sent any learning requests.</p>
        ) : (
          outgoing.map((item) => (
            <article className="details-card" key={item.id}>
              <h3>
                {item.skill_name} — {item.creator_username}
              </h3>

              <p>{item.message || 'No message provided.'}</p>
              <p>Status: {item.status}</p>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
