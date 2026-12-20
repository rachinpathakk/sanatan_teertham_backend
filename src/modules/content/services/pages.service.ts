import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { type Includeable } from 'sequelize';

import { PublicationStatus } from '../../../common/enums/publication-status.enum';
import { ResourceNotFoundException } from '../../../common/exceptions/app.exception';
import type { MediaUrl } from '../../media/media.types';
import { Media } from '../../media/models/media.model';
import { MediaService } from '../../media/services/media.service';
import { PageType } from '../content.enums';
import { Page } from '../models/page.model';

const IMAGE_INCLUDE: Includeable = {
  model: Media,
  as: 'featuredImage',
  attributes: ['id', 'storageKey'],
};

/**
 * The texts laid over the built-in pages of the website (see Page). Read-only:
 * there is no page editor, and a page that is missing leaves the built-in text.
 */
@Injectable()
export class PagesService {
  constructor(
    @InjectModel(Page) private readonly pageModel: typeof Page,
    private readonly media: MediaService,
  ) {}

  get mediaUrl(): MediaUrl {
    return this.media.urlOf;
  }

  async getPublicBySlug(slug: string): Promise<Page> {
    const page = await this.pageModel.findOne({
      where: { slug, status: PublicationStatus.Published },
      include: [IMAGE_INCLUDE],
    });
    if (!page) throw this.notFound();
    return page;
  }

  async getPublicHome(): Promise<Page> {
    const page = await this.pageModel.findOne({
      where: { pageType: PageType.Home, status: PublicationStatus.Published },
      include: [IMAGE_INCLUDE],
    });
    if (!page)
      throw new ResourceNotFoundException('No homepage has been published');
    return page;
  }

  private notFound(): ResourceNotFoundException {
    return new ResourceNotFoundException('Page not found');
  }
}
