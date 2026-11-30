import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../api';
import { useAuth } from '../auth';

interface CommunityUser {
  id: number;
  username: string;
  bio: string | null;
  avatar_url: string | null;
  created_at: string | null;
}

const PAGE_SIZE = 100;

export default function Community() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState<CommunityUser[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);

  async function loadMore() {
    setLoadingMore(true);
    setError('');

    try {
      const data = await request<{
        users: CommunityUser[];
        pagination: { limit: number; offset: number };
      }>(`/users?limit=${PAGE_SIZE}&offset=${users.length}`);

      setUsers(previous => [...previous, ...data.users]);
      setHasMore(data.users.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load more members.');
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    request<{
      users: CommunityUser[];
      pagination: { limit: number; offset: number };
    }>(`/users?limit=${PAGE_SIZE}&offset=0`, { signal: controller.signal })
      .then(data => {
        setUsers(data.users);
        setHasMore(data.users.length === PAGE_SIZE);
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load members.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  const filteredUsers = users.filter(member => {
    const term = search.trim().toLowerCase();

    return (
      member.username.toLowerCase().includes(term) ||
      (member.bio ?? '').toLowerCase().includes(term)
    );
  });

  return (
    <main className="page-container">
      <header className="feed-header">
        <div>
          <p className="eyebrow">IDEALOOP COMMUNITY</p>
          <h1>Meet the Community</h1>
          <p className="subtitle">
            Discover other members, explore their profiles, and find people
            who share your interests and skills.
          </p>
        </div>
      </header>

      <section className="community-search">
        <label htmlFor="community-search">Search members</label>
        <input
          id="community-search"
          type="search"
          placeholder="Search by username or bio..."
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </section>

      {error && <p className="error-message" role="alert">{error}</p>}

      {loading ? (
        <p className="status-message" role="status">Loading community members...</p>
      ) : filteredUsers.length === 0 ? (
        <div className="empty-state">
          <h2>{search ? 'No members found' : 'No members yet'}</h2>
          <p>
            {search
              ? 'Try searching with a different username or keyword.'
              : 'There are currently no members to display.'}
          </p>
        </div>
      ) : (
        <>
          <div className="community-grid">
            {filteredUsers.map(member => (
              <article className="community-card" key={member.id}>
                <div className="community-card-header">
                  {member.avatar_url ? (
                    <img
                      className="community-avatar"
                      src={member.avatar_url}
                      alt={`${member.username}'s profile`}
                    />
                  ) : (
                    <div className="community-avatar community-avatar-placeholder">
                      {member.username.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div>
                    <h2>{member.username}</h2>
                    <span className="community-member-label">
                      {currentUser?.id === member.id ? 'You' : 'IdeaLoop member'}
                    </span>
                  </div>
                </div>

                <p className="community-bio">
                  {member.bio?.trim() || 'This member has not added a bio yet.'}
                </p>

                <div className="community-card-footer">
                  <Link className="text-link" to={`/users/${member.id}`}>
                    View Profile
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {hasMore && (
            <div className="community-load-more">
              <button
                className="primary-button"
                onClick={loadMore}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading...' : 'Load More Members'}
              </button>
            </div>
          )}
        </>
      )}

      {!loading && (
        <p className="community-count">
          Showing {filteredUsers.length} of {users.length} loaded members
        </p>
      )}
    </main>
  );
}