import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getProjects } from "../api";

type ProjectPage = Awaited<ReturnType<typeof getProjects>>;

export default function ProfileProjects({ userId, isOwner }: { userId: number; isOwner: boolean }) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<ProjectPage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    setError("");
    getProjects({ userId, offset, sort: "newest" }, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setPage(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "Unable to load projects.");
        }
      });
    return () => controller.abort();
  }, [userId, offset, attempt]);

  return (
    <section className="details-card" aria-labelledby="profile-projects-title">
      <h2 id="profile-projects-title">{isOwner ? "My Projects" : "Projects"}</h2>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setAttempt(current => current + 1)}>Retry</button>
        </>
      ) : !page ? (
        <p role="status">Loading projects…</p>
      ) : (
        <>
          {page.projects.length ? (
            <ul>
              {page.projects.map(project => (
                <li key={project.id}>
                  <Link to={`/projects/${project.id}`}>{project.title}</Link>{" "}
                  <span>{project.is_seeking_collaborators ? "Seeking collaborators" : "Not seeking collaborators"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{offset > 0 ? "No projects on this page." : "No projects published yet."}
              {isOwner && offset === 0 && <> <Link to="/projects/new">Create a project</Link></>}
            </p>
          )}
          {(offset > 0 || page.pagination.has_more) && (
            <div aria-label="Profile project pages" role="group">
              <button type="button" disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - page.pagination.limit))}>Previous</button>{" "}
              <button type="button" disabled={!page.pagination.has_more}
                onClick={() => setOffset(offset + page.pagination.limit)}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
