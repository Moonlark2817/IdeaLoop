import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  deleteProject,
  getProject,
  getProjectMedia,
  getProjectTags,
  getPublicUser,
  safeUrl,
  type ProjectAssociations,
  type PublicUser,
} from "../api";

import Comments from "../components/Comments";
import ProjectImageUpload from "../components/ProjectImageUpload";
import LikeSaveButtons from "../components/LikeSaveButtons";
import { useAuth } from "../auth";
import type { Project, ProjectMedia } from "../types";

export default function ProjectDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [creator, setCreator] = useState<PublicUser | null>(null);
  const [associations, setAssociations] = useState<ProjectAssociations>({
    tags: [],
    skills: []
  });
  const [media, setMedia] = useState<ProjectMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [error, setError] = useState("");
  const [associationError, setAssociationError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setMediaLoading(true);
    setError("");
    setAssociationError("");
    setMediaError("");
    setProject(null);
    setCreator(null);
    setMedia([]);
    setAssociations({ tags: [], skills: [] });
    setDeleting(false);

    if (!id) {
      setError("Invalid project ID.");
      setLoading(false);
      setMediaLoading(false);
      return () => controller.abort();
    }

    getProject(id, controller.signal)
      .then((data) => {
  if (!controller.signal.aborted) {
    setProject(data);

    getPublicUser(data.user_id, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setCreator(response.user);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCreator(null);
        }
      });
  }
})

      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Unable to load project.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    getProjectTags(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
           if (
  !Array.isArray(data?.tags) ||
  !Array.isArray(data?.skills)
) {
  throw new Error("Invalid project associations response.");
}

setAssociations(data);

        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAssociationError("Unable to load project tags and skills.");
        }
      });

    getProjectMedia(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(data?.media)) {
  throw new Error("Invalid project media response.");
}

setMedia(data.media);

        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMediaError("Unable to load project images.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMediaLoading(false);
        }
      });

    return () => controller.abort();
  }, [id]);

  async function handleDelete() {
    if (!id || !project || deleting || project.user_id !== user?.id) {
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete this project? All media, comments and replies, likes, saves, and project-linked collaboration requests will also be deleted. This cannot be undone."
    );

    if (!confirmed) return;

    try {
      setDeleting(true);
      setError("");
      await deleteProject(id);
      navigate("/projects");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete project."
      );
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="page-container">
        Loading project...
      </main>
    );
  }

  if (!project) {
    return (
      <main className="page-container">
        <p className="error-message" role="alert">
          {error || "Project not found."}
        </p>
        <Link to="/projects" className="text-link">
          Back to projects
        </Link>
      </main>
    );
  }

  const isOwner = user?.id === project.user_id;

  return (
    <main className="page-container">
      <Link to="/projects" className="back-link">
        ← Back to Projects
      </Link>

      <article className="details-card">
        <div className="details-top">
          <span className="project-category">
            Community Project
          </span>

          {project.is_seeking_collaborators && (
            <span className="collaborator-badge">
              Seeking Collaborators
            </span>
          )}
        </div>

        <h1>{project.title}</h1>


        <p className="project-meta">
  Project #{project.id} · By{" "}
  <strong>
    {creator?.username || `User #${project.user_id}`}
  </strong>
  {" · Created "}
  {project.created_at
    ? new Date(project.created_at).toLocaleDateString()
    : "Unknown date"}
</p>

        <div className="details-section">
          <h2>About This Project</h2>
          <p className="details-description">
            {project.description}
          </p>
        </div>

        {associations.tags.length > 0 && (
          <div className="details-section">
            <h2>Project Tags</h2>
            <div>
              {associations.tags.map((tag) => (
                <span key={tag.id} className="project-category">
                  {tag.name}{" "}
                </span>
              ))}
            </div>
          </div>
        )}

        {associations.skills.length > 0 && (
          <div className="details-section">
            <h2>Project Skills</h2>
            <div>
              {associations.skills.map((skill) => (
                <span key={skill.id} className="project-category">
                  {skill.name}{" "}
                </span>
              ))}
            </div>
          </div>
        )}

        {associationError && (
          <p className="error-message" role="alert">
            {associationError}
          </p>
        )}

        <div className="details-section">
          <h2>Project Gallery</h2>

          {mediaLoading && <p>Loading project images...</p>}

          {mediaError && (
            <p className="error-message" role="alert">
              {mediaError}
            </p>
          )}

          {!mediaLoading && !mediaError && media.length === 0 && (
            <p>No project images have been added yet.</p>
          )}

          {media.length > 0 && (
            <div className="project-media-gallery">
              {media
                .filter((item) => item.media_type === "image")
                .map((item, index) => (
                  <img
                    key={item.id}
                    src={item.media_url}
                    alt={`${project.title} - Image ${index + 1}`}
                    className="project-gallery-image"
                    loading="lazy"
                  />
                ))}
            </div>
          )}
        </div>

        {isOwner && !mediaLoading && (
          <ProjectImageUpload
            key={project.id}
            projectId={String(project.id)}
            onUploaded={(item) => {
              setMedia((current) => [...current, item]);
            }}
          />
        )}

        {safeUrl(project.project_url) && (
          <div className="details-section">
            <h2>Project Link</h2>
            <a
              href={project.project_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="text-link"
            >
              Visit Project →
            </a>
          </div>
        )}

        <LikeSaveButtons projectId={String(project.id)} />

        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}

        {isOwner && (
          <div className="details-actions">
            <Link
              to={`/projects/${project.id}/edit`}
              className="primary-button"
            >
              Edit Project
            </Link>

            <button
              className="danger-button"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete Project"}
            </button>
          </div>
        )}
      </article>

      <Comments key={id} project={String(project.id)} />
    </main>
  );
}
