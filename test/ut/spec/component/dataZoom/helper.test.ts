
/*
* Licensed to the Apache Software Foundation (ASF) under one
* or more contributor license agreements.  See the NOTICE file
* distributed with this work for additional information
* regarding copyright ownership.  The ASF licenses this file
* to you under the Apache License, Version 2.0 (the
* "License"); you may not use this file except in compliance
* with the License.  You may obtain a copy of the License at
*
*   http://www.apache.org/licenses/LICENSE-2.0
*
* Unless required by applicable law or agreed to in writing,
* software distributed under the License is distributed on an
* "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
* KIND, either express or implied.  See the License for the
* specific language governing permissions and limitations
* under the License.
*/

import { findEffectedDataZooms } from '../../../../../src/component/dataZoom/helper';
import { createChart, getECModel } from '../../../core/utHelper';
import { EChartsType } from '../../../../../src/echarts';
import { AxisBaseModel } from '../../../../../src/coord/AxisBaseModel';



describe('dataZoom/helper', function () {

    describe('slider time-axis shadow', function () {
        it('keeps shadow points aligned with a month-long break and after updating it', function () {
            const chart = createChart({ width: 500, height: 400, opts: { renderer: 'svg', ssr: true, width: 500, height: 400 } });
            const start = Date.UTC(2024, 3, 9, 9, 30);
            const breakStart = Date.UTC(2024, 3, 9, 16, 1);
            const breakEnd = Date.UTC(2024, 4, 15, 9, 30);
            const end = Date.UTC(2024, 4, 15, 16, 0);
            const sample = Date.UTC(2024, 4, 15, 12, 0);
            const data = [[start, 1], [breakStart, NaN], [breakEnd, 2], [sample, 3], [end, 4]];

            function checkShadow(breaks: {start: number, end: number, gap: string}[]) {
                chart.setOption({
                    useUTC: true,
                    xAxis: { type: 'time', min: start, max: end, breaks: breaks },
                    yAxis: { type: 'value' },
                    dataZoom: { type: 'slider', showDataShadow: true },
                    series: { type: 'line', data: data }
                });
                const model = getECModel(chart);
                const axis = (model.getComponent('xAxis') as AxisBaseModel).axis;
                const view = (chart as any)._componentsMap[model.getComponent('dataZoom').__viewId];
                const points: number[][] = view._shadowPolylinePts;
                const width = view._size[0];
                // The non-empty samples after the gap must follow the axis, not elapsed time.
                expect(points[points.length - 2][0] / width).toBeCloseTo(axis.scale.normalize(sample), 4);
                return points.map(point => point.slice());
            }

            try {
                checkShadow([]);
                const initial = checkShadow([{ start: breakStart, end: breakEnd, gap: '1%' }]);
                chart.dispatchAction({ type: 'dataZoom', start: 20, end: 80 });
                const zoomedView = (chart as any)._componentsMap[getECModel(chart).getComponent('dataZoom').__viewId];
                expect(zoomedView._shadowPolylinePts[initial.length - 2][0]).toBeCloseTo(initial[initial.length - 2][0]);
                expect(zoomedView._shadowPolylinePts[initial.length - 2][0] / zoomedView._size[0])
                    .toBeGreaterThan(0.5);
                const width = zoomedView._size[0];
                const selected = zoomedView._displayables.dataShadowSegs[1].getClipPath().shape;
                expect(selected.x).toBeCloseTo(width * 0.2);
                expect(selected.width).toBeCloseTo(width * 0.6);
                expect(zoomedView._displayables.filler.shape.x).toBeCloseTo(selected.x);
                expect(zoomedView._displayables.handles[0].x - 1).toBeCloseTo(selected.x);
                expect(zoomedView._displayables.handles[1].x + 1).toBeCloseTo(selected.x + selected.width);
                const svg = chart.renderToSVGString();
                expect(svg).toContain('<svg');
                expect(svg).not.toMatch(/NaN|Infinity/);
                chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 });
                checkShadow([{ start: breakStart, end: Date.UTC(2024, 4, 1), gap: '1%' }]);
            }
            finally {
                chart.dispose();
            }
        });
        it('keeps sampled dense shadows finite across a NaN gap', function () {
            const chart = createChart();
            const start = Date.UTC(2024, 3, 9, 9, 30);
            const next = Date.UTC(2024, 4, 15, 9, 30);
            const minute = 60 * 1000;
            const data: number[][] = [];
            for (let i = 0; i < 391; i++) {
                data.push([start + i * minute, i]);
            }
            data.push([start + 391 * minute, NaN]);
            for (let i = 0; i < 391; i++) {
                data.push([next + i * minute, i + 391]);
            }
            try {
                chart.setOption({
                    useUTC: true,
                    xAxis: { type: 'time', breaks: [{ start: start + 391 * minute, end: next, gap: '1%' }] },
                    yAxis: { type: 'value' },
                    dataZoom: { type: 'slider', showDataShadow: true },
                    series: { type: 'line', data: data }
                });
                const model = getECModel(chart);
                const axis = (model.getComponent('xAxis') as AxisBaseModel).axis;
                const view = (chart as any)._componentsMap[model.getComponent('dataZoom').__viewId];
                const points: number[][] = view._shadowPolylinePts;
                const width = view._size[0];
                expect(points.length).toBeGreaterThan(300);
                expect(points.every(point => point.every(Number.isFinite))).toBe(true);
                // The sampled last trading minute stays near the far edge, not near 100% elapsed time.
                expect(points[points.length - 1][0] / width).toBeCloseTo(axis.scale.normalize(next + 390 * minute), 4);
                expect(points.some(point => point[1] === 0)).toBe(true);
            }
            finally {
                chart.dispose();
            }
        });
    });

    describe('findLinkedNodes', function () {

        let chart: EChartsType;
        beforeEach(function () {
            chart = createChart();
        });

        afterEach(function () {
            chart.dispose();
        });

        it('findLinkedNodes_base', function () {
            chart.setOption({
                xAxis: [{}, {}, {}, {}, {}, {}],
                yAxis: [{}, {}, {}, {}, {}, {}],
                dataZoom: [
                    { id: 'dz0', xAxisIndex: [1, 2], yAxisIndex: [0] },
                    { id: 'dz1', xAxisIndex: [3], yAxisIndex: [1] },
                    { id: 'dz2', xAxisIndex: [5], yAxisIndex: [] },
                    { id: 'dz3', xAxisIndex: [2, 5], yAxisIndex: [] }
                ]
            });

            const payload = { type: 'dataZoom', dataZoomIndex: 0 };
            const dzModels = findEffectedDataZooms(getECModel(chart), payload);

            expect(dzModels.length === 3);
            expect(dzModels[0] === getECModel(chart).getComponent('dataZoom', 0)).toEqual(true);
            expect(dzModels[1] === getECModel(chart).getComponent('dataZoom', 3)).toEqual(true);
            expect(dzModels[2] === getECModel(chart).getComponent('dataZoom', 2)).toEqual(true);
        });

        it('findLinkedNodes_crossXY', function () {
            chart.setOption({
                xAxis: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}],
                yAxis: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}],
                dataZoom: [
                    { id: 'dz0', xAxisIndex: [1, 2], yAxisIndex: [0] },
                    { id: 'dz1', xAxisIndex: [3], yAxisIndex: [3, 0] },
                    { id: 'dz2', xAxisIndex: [6, 3], yAxisIndex: [9] },
                    { id: 'dz3', xAxisIndex: [5, 3], yAxisIndex: [] },
                    { id: 'dz4', xAxisIndex: [8], yAxisIndex: [4] }
                ]
            });

            const payload = { type: 'dataZoom', dataZoomIndex: 0 };
            const dzModels = findEffectedDataZooms(getECModel(chart), payload);

            expect(dzModels.length === 4);
            expect(dzModels[0] === getECModel(chart).getComponent('dataZoom', 0)).toEqual(true);
            expect(dzModels[1] === getECModel(chart).getComponent('dataZoom', 1)).toEqual(true);
            expect(dzModels[2] === getECModel(chart).getComponent('dataZoom', 2)).toEqual(true);
            expect(dzModels[3] === getECModel(chart).getComponent('dataZoom', 3)).toEqual(true);
        });

        it('findLinkedNodes_emptySourceModel', function () {
            chart.setOption({
                xAxis: [{}, {}, {}, {}, {}, {}, {}, {}, {}],
                yAxis: [{}, {}, {}, {}, {}, {}, {}, {}, {}],
                dataZoom: [
                    { id: 'dz0', xAxisIndex: [1, 2], yAxisIndex: [0] },
                    { id: 'dz1', xAxisIndex: [3], yAxisIndex: [3, 0] },
                    { id: 'dz2', xAxisIndex: [6, 3], yAxisIndex: [9] },
                    { id: 'dz3', xAxisIndex: [5, 3], yAxisIndex: [] },
                    { id: 'dz4', xAxisIndex: [8], yAxisIndex: [4] }
                ]
            });

            const payload = { type: 'other' };
            const dzModels = findEffectedDataZooms(getECModel(chart), payload);

            expect(dzModels.length === 0);
        });

    });

});