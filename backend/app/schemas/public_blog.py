"""Allow-list schemas for the unauthenticated blog API.

As with listings, only fields declared here can leave a public route. Editor
notes, author identity, view counts and image upload metadata are dropped.
"""
from typing import Any, List, Optional

from app.schemas.public_listing import PublicSchema


class PublicBlogImage(PublicSchema):
    url: Any = None
    altText: Any = None
    caption: Any = None
    width: Any = None
    height: Any = None
    format: Any = None
    order: Any = None


class PublicContentBlock(PublicSchema):
    type: Any = None
    content: Any = None
    image: Optional[PublicBlogImage] = None
    listItems: Any = None
    level: Any = None
    alignment: Any = None
    isBold: Any = None
    isItalic: Any = None


class PublicBlogWorkspace(PublicSchema):
    workspaceId: Any = None
    slug: Any = None
    displayName: Any = None
    locality: Any = None
    city: Any = None
    workspaceImages: Optional[List[PublicBlogImage]] = None
    linkType: Any = None
    showInSidebar: Any = None
    showInContent: Any = None
    customDescription: Any = None


class PublicBlogSEO(PublicSchema):
    metaTitle: Any = None
    metaDescription: Any = None
    keywords: Any = None
    ogTitle: Any = None
    ogDescription: Any = None
    ogImage: Any = None
    twitterCard: Any = None
    twitterTitle: Any = None
    twitterDescription: Any = None
    twitterImage: Any = None
    canonicalUrl: Any = None
    schemaMarkup: Any = None


class PublicBlogCard(PublicSchema):
    blogId: str
    title: Any = None
    slug: Any = None
    excerpt: Any = None
    featuredImage: Optional[PublicBlogImage] = None
    categories: Any = None
    tags: Any = None
    publishedAt: Any = None
    wordCount: Any = None
    readingTime: Any = None
    isFeatured: Any = None
    associatedWorkspaces: Optional[List[PublicBlogWorkspace]] = None


class PublicBlogPost(PublicBlogCard):
    status: Any = None
    contentBlocks: Optional[List[PublicContentBlock]] = None
    seoMetadata: Optional[PublicBlogSEO] = None
    allowComments: Any = None
    createdAt: Any = None
    updatedAt: Any = None


class PublicBlogPage(PublicSchema):
    blogs: List[PublicBlogCard]
    total: int
    page: int
    limit: int
    totalPages: int
