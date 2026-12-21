import {createClassroomEndpoint} from '../backend/classroom-endpoint.mjs';

const classroom = createClassroomEndpoint();
export default {fetch: request => classroom(request, process.env)};
