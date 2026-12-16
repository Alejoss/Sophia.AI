# Documentation Index

Welcome to the Sophia.AI Academia Blockchain documentation hub. This directory contains comprehensive documentation for all aspects of the project.

## 📚 Documentation Structure

### [Architecture](architecture/)
System design, data models, API architecture, and blockchain integration:
- [Overview](architecture/overview.md) - System architecture and high-level design
- [Data Models](architecture/data-models.md) - Database schema and entity relationships
- [API Design](architecture/api-design.md) - API architecture and design principles
- [Topics & Knowledge Paths](architecture/topics-and-knowledge-paths.md) - Topics, timelines, and learning paths
- [Topic RAG & embeddings](architecture/topic-rag-embeddings.md) - Qdrant vectors, embed worker, topic consultations
- [Club de Lectura](architecture/book-clubs.md) - Book club hub, Foro, Investigación, and staff dashboard
- [Blockchain Integration](architecture/blockchain-integration.md) - Bitcoin transcript certification + legacy EVM contracts

### [API Documentation](api/)
Complete API reference and usage guides:
- [API Index](api/README.md) - API documentation overview
- [Authentication](api/authentication.md) - Authentication endpoints and flows
- [Endpoints](api/endpoints.md) - Complete endpoint reference
- [Transcript ingest](api/transcript-ingest.md) - External worker queue + transcript upsert (S3 / YouTube)
- [Knowledge-path ingest](api/knowledge-path-ingest.md) - Worker detail for path nodes + transcript/embedding state
- [Vincent knowledge-path edit](api/vincent-knowledge-path.md) - Reorder a curriculum and edit node timings with the Vincent key
- [Vincent content catalog](api/vincent-content.md) - Collection ids plus thumbnail, card text, `authored_on`, and `duration_ms` for the local worker
- [Knowledge-path snapshot readiness](api/knowledge-path-snapshot-readiness.md) - Author/staff publish readiness (JWT)
- [Transcript certification](hackathon/transcript-anchor.md) - Bitcoin OP_RETURN anchors for transcript `text_hash`
- [Examples](api/examples.md) - API usage examples
- [Errors](api/errors.md) - Error codes and handling

### [Payments](payments/)
Crypto checkout (NOWPayments + self-custody Bitcoin Cash):
- [Payments index](payments/README.md) - Which product uses which path
- [NOWPayments setup](payments/nowpayments-setup.md) - Hosted BCH/XMR for events, paths, and anchor requests
- [BCH directo](payments/bch-direct.md) - Self-custody exact-amount BCH for transcript-anchor requests

### [Deployment](deployment/)
Deployment guides for different environments:
- [Deployment Index](deployment/README.md) - Deployment guide overview
- [Local Development](deployment/local-development.md) - Local setup and development
- [Production](deployment/production.md) - Production deployment guide
- [Docker](deployment/docker.md) - Docker configuration and usage
- [Environment Variables](deployment/environment-variables.md) - Environment configuration reference

### [Operations](operations/)
Runbooks for external workers and platform features:
- [Qdrant embeddings](operations/qdrant-embeddings.md) - Embed worker queue/ack + Qdrant Cloud
- [Topic RAG chat](operations/topic-rag-chat.md) - Authenticated topic consultations
- [Import a library from S3](operations/import-s3-library.md) - Upload a large lot to the media bucket, then link it to a user library

### [Development](development/)
Development guides for different parts of the system:
- [Development Index](development/README.md) - Development guide overview
- [Backend](development/backend/) - Django backend development
  - [Models](development/backend/models.md) - Model documentation
  - [Views & Serializers](development/backend/views-serializers.md) - Views and serializers
  - [Management Commands](development/backend/management-commands.md) - Django management commands
  - [Web3 Integration](development/backend/web3-integration.md) - Blockchain integration
- [Frontend](development/frontend/) - React frontend development
  - [Components](development/frontend/components.md) - Component documentation
  - [Routing](development/frontend/routing.md) - Routing structure
  - [State Management](development/frontend/state-management.md) - Context and state
  - [API Integration](development/frontend/api-integration.md) - API client usage
- [Contracts](development/contracts/) - Smart contract development
  - [Contracts](development/contracts/contracts.md) - Contract documentation
  - [Deployment](development/contracts/deployment.md) - Contract deployment
  - [Integration](development/contracts/integration.md) - Backend/frontend integration

### [Testing](testing/)
Testing strategy and patterns:
- [Testing Index](testing/README.md) - Testing guide overview
- [Strategy](testing/strategy.md) - Testing approach and philosophy
- [Backend Tests](testing/backend-tests.md) - Django test patterns
- [Frontend Tests](testing/frontend-tests.md) - React test patterns

### [Security](security/)
Security practices and guidelines:
- [Security Index](security/README.md) - Security guide overview
- [Authentication](security/authentication.md) - Authentication security
- [API Security](security/api-security.md) - API security practices
- [Best Practices](security/best-practices.md) - General security practices

## 🚀 Quick Links

- **[Ethereum hackathon specification](hackathon/hackathon-ethereum-credentials.md)** — Agreed NFT credentials, IPFS course snapshots, and transcript registry scope (planned).
- **[Ethereum hackathon development plan](hackathon/hackathon-ethereum-development-plan.md)** — Implementation sequence and acceptance criteria.
- **[Knowledge-path funding (BCH BLAZE)](hackathon/knowledge-path-funding.md)** — Crowdfund a knowledge path. A pledge receipt reclaims funds. The finished path is open to everyone.

- **Getting Started**: [Setup Guide](../Setup.md)
- **Contributing**: [CONTRIBUTING.md](../CONTRIBUTING.md)
- **API Documentation**: [Swagger UI](http://localhost:8000/swagger/) (when running locally)
- **Main README**: [README.md](../README.md)

## 📖 How to Use This Documentation

1. **New to the project?** Start with [Architecture Overview](architecture/overview.md) and [Local Development](deployment/local-development.md)
2. **Want to develop?** Check the [Development Guides](development/)
3. **Deploying?** See the [Deployment Guides](deployment/)
4. **Using the API?** Go to [API Documentation](api/)
5. **Working with contracts?** See [Contract Development](development/contracts/)

## 🔄 Documentation Updates

This documentation is actively maintained. If you find errors or want to contribute:

1. Check [CONTRIBUTING.md](../CONTRIBUTING.md) for guidelines
2. Create an issue with the `DOCS-XXXX` prefix
3. Review and commit your improvements directly to `develop`; follow [the Git workflow](../CONTRIBUTING.md#development-workflow).

## 📝 Documentation Standards

- All documentation is written in Markdown
- Code examples should be tested and working
- Diagrams use Mermaid syntax when possible
- Keep documentation up to date with code changes
- Include examples for common use cases

---

**Last Updated**: 2024-01-01  
**Maintained by**: Sophia.AI Academia Blockchain Team

