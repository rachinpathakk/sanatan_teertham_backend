import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import type { Sequelize } from 'sequelize-typescript';

import { ArticleSummaryDto } from '../content/dto/content-response.dto';
import { PublicTestimonialDto } from '../content/dto/testimonial-response.dto';
import { ArticlesService } from '../content/services/articles.service';
import { TestimonialsService } from '../content/services/testimonials.service';
import { FinanceService } from '../finance/finance.service';
import { TemplesService } from '../temples/services/temples.service';
import {
  DevelopmentStatus,
  OperationalStatus,
  UNDER_DEVELOPMENT_STATUSES,
} from '../temples/temples.enums';
import { PublicHomeSlideDto } from './dto/home-slide.dto';
import {
  HomeDevelopmentCountsDto,
  HomeFinanceDto,
  HomePlaceDto,
  HomeSummaryDto,
  HomeTempleCountsDto,
} from './dto/home-summary.dto';
import { HomeSlidePlacement } from './home.enums';
import { HomeSlidesService } from './home-slides.service';

/** How many cards of each kind the homepage shows. */
const HOME_CARDS = 3;

/** How many cards each slider (temples, testimonials) holds. */
const SLIDER_CARDS = 8;

/** Development groups used by the homepage counts. */
export const HOME_DEVELOPMENT_GROUPS = Object.freeze({
  completed: [DevelopmentStatus.Completed],
  ongoing: [DevelopmentStatus.WorkStarted, DevelopmentStatus.UnderRenovation],
  upcoming: [DevelopmentStatus.LandPurchased],
  onHold: [DevelopmentStatus.OnHold],
});

/**
 * GET /home/summary: one request for the homepage. Everything comes from
 * records: published temples, verified donations (SUCCESS), the expenses the
 * trust chose to show, published testimonials and articles. Nothing is
 * invented: an empty group is an empty list or a 0 count, and the website
 * decides how to show that.
 */
@Injectable()
export class HomeService {
  constructor(
    private readonly finance: FinanceService,
    private readonly articles: ArticlesService,
    private readonly testimonials: TestimonialsService,
    private readonly temples: TemplesService,
    private readonly slides: HomeSlidesService,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

  async summary(): Promise<HomeSummaryDto> {
    const [
      finance,
      testimonials,
      insights,
      places,
      testimonialStats,
      heroSlides,
      aboutSlides,
    ] = await Promise.all([
      this.financeSummary(),
      this.testimonials.featured(SLIDER_CARDS),
      this.articles.highlights(HOME_CARDS),
      this.templeSliders(),
      this.testimonials.stats(),
      this.slides.listActive(HomeSlidePlacement.Hero),
      this.slides.listActive(HomeSlidePlacement.About),
    ]);
    const slideUrl = this.slides.mediaUrl;
    const articleUrl = this.articles.mediaUrl;
    return Object.assign(new HomeSummaryDto(), {
      slides: {
        hero: heroSlides.map((s) => PublicHomeSlideDto.fromModel(s, slideUrl)),
        about: aboutSlides.map((s) =>
          PublicHomeSlideDto.fromModel(s, slideUrl),
        ),
      },
      temples: places.counts,
      completedTemples: places.completed,
      ongoingTemples: places.ongoing,
      testimonialStats,
      development: places.development,
      finance,
      testimonials: testimonials.map((t) =>
        PublicTestimonialDto.fromModel(t, this.testimonials.mediaUrl),
      ),
      insights: insights.map((a) => ArticleSummaryDto.fromModel(a, articleUrl)),
      generatedAt: new Date(),
    });
  }

  /**
   * The two temple sliders and the temple counts, filtered the way the
   * temples page filters them: completed, and under development.
   */
  private async templeSliders(): Promise<{
    counts: HomeTempleCountsDto;
    development: HomeDevelopmentCountsDto;
    completed: HomePlaceDto[];
    ongoing: HomePlaceDto[];
  }> {
    const [completed, ongoing, rows] = await Promise.all([
      this.temples.listPublicInDevelopmentStatuses(
        HOME_DEVELOPMENT_GROUPS.completed,
        SLIDER_CARDS,
      ),
      this.temples.listPublicInDevelopmentStatuses(
        UNDER_DEVELOPMENT_STATUSES,
        SLIDER_CARDS,
      ),
      this.temples.countPublicByStatus(),
    ]);
    const count = (match: (row: (typeof rows)[number]) => boolean): number =>
      rows.filter(match).reduce((total, row) => total + row.count, 0);
    const inStages = (stages: readonly DevelopmentStatus[]) =>
      count((row) => stages.includes(row.developmentStatus));
    const templeUrl = this.temples.mediaUrl;
    return {
      counts: {
        completed: inStages(HOME_DEVELOPMENT_GROUPS.completed),
        ongoing: inStages(UNDER_DEVELOPMENT_STATUSES),
        open: count((row) => row.operationalStatus === OperationalStatus.Open),
        temporarilyClosed: count(
          (row) =>
            row.operationalStatus === OperationalStatus.TemporarilyClosed,
        ),
      },
      development: {
        completed: inStages(HOME_DEVELOPMENT_GROUPS.completed),
        ongoing: inStages(HOME_DEVELOPMENT_GROUPS.ongoing),
        upcoming: inStages(HOME_DEVELOPMENT_GROUPS.upcoming),
        onHold: inStages(HOME_DEVELOPMENT_GROUPS.onHold),
      },
      completed: completed.map((t) => HomePlaceDto.fromTemple(t, templeUrl)),
      ongoing: ongoing.map((t) => HomePlaceDto.fromTemple(t, templeUrl)),
    };
  }

  private async financeSummary(): Promise<HomeFinanceDto> {
    const [summary, [latest]] = await Promise.all([
      this.finance.summary({}, true),
      this.sequelize.query<{ last_received_at: Date | null }>(
        `SELECT MAX(received_at) AS last_received_at FROM donations WHERE status = 'SUCCESS'`,
        { type: QueryTypes.SELECT },
      ),
    ]);
    return {
      currency: summary.currency,
      donationsReceived: summary.donationsReceived,
      publishedExpenses: summary.recordedExpenses,
      lastRecordedAt: latest?.last_received_at ?? null,
    };
  }
}
